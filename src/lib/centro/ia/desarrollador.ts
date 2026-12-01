// src/lib/centro/ia/desarrollador.ts
// La nota semanal «Para el desarrollador» (spec §11). SERVIDOR, desde el reloj
// (`/api/push/dispatch`, cliente de servicio, SIN RLS): todas las lecturas
// filtran por `user_id` a mano, y solo existe para DESARROLLADOR_EMAIL.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { iaDeepSeek } from "@/config/env";
import { generarJsonDeepSeek } from "@/lib/ai/deepseek-provider";
import { IDENTIDAD, MODO_DESARROLLADOR } from "@/lib/domain/centro/ia/prompt.ts";
import { DEFAULT_TIMEZONE, isValidTimeZone, timeInTimeZone, todayInTimeZone } from "@/lib/domain/datetime.ts";
import { notifySystem } from "@/lib/push/notify";
import { leerManual } from "./manual";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, "public", any>;

/** El lunes, a partir de esta hora local. */
const HORA = 9;

const Salida = z.object({
  nota: z.string().min(1).max(4000),
  sugerencias: z
    .array(z.object({ titulo: z.string().min(1).max(160), detalle: z.string().max(4000), evidencia: z.record(z.unknown()).optional() }))
    .max(3)
});

async function idDelDesarrollador(db: Admin, email: string): Promise<string | null> {
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) return null;
    const u = data.users.find((x) => x.email?.toLowerCase() === email);
    if (u) return u.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

function semanaISO(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  const dia = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dia + 3);
  const primerJueves = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const semana = 1 + Math.round(((d.getTime() - primerJueves.getTime()) / 86_400_000 - 3 + ((primerJueves.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${String(semana).padStart(2, "0")}`;
}

/** Devuelve 1 si escribió la nota, 0 si no tocaba o no pudo. Nunca lanza. */
export async function despacharNotaDesarrollador(db: Admin, ahora: Date): Promise<number> {
  try {
    const config = iaDeepSeek();
    if (!config.activa || !config.desarrolladorEmail) return 0;
    const userId = await idDelDesarrollador(db, config.desarrolladorEmail);
    if (!userId) return 0;

    const { data: perfil } = await db.from("profiles").select("timezone").eq("user_id", userId).maybeSingle();
    const zona = perfil?.timezone && isValidTimeZone(perfil.timezone) ? perfil.timezone : DEFAULT_TIMEZONE;
    const hoy = todayInTimeZone(zona, ahora);
    const hora = Number(timeInTimeZone(zona, ahora).slice(0, 2));
    if (new Date(`${hoy}T12:00:00Z`).getUTCDay() !== 1 || hora < HORA) return 0;

    const dedupeKey = `dev:${semanaISO(hoy)}`;
    const { data: ya } = await db.from("notifications").select("id").eq("user_id", userId).eq("dedupe_key", dedupeKey).maybeSingle();
    if (ya) return 0;
    // Se apunta ANTES de llamar al modelo: un fallo no se reintenta cada cinco minutos.
    await notifySystem({ userId, kind: "coach", title: "Nota para el desarrollador", body: "", href: "/home?centro=1", dedupeKey, silencioso: true });

    const desde = new Date(ahora.getTime() - 30 * 86_400_000).toISOString();
    const [manual, { data: visitas }, { data: acciones }, { data: fallos }, { data: previas }] = await Promise.all([
      leerManual(),
      db.from("nav_visitas").select("ruta").eq("user_id", userId).gte("created_at", desde).limit(5000),
      db.from("agente_acciones").select("tabla, operacion, estado, resumen, motivo").eq("user_id", userId).in("estado", ["deshecha", "rechazada", "fallida"]).gte("created_at", desde).limit(100),
      db.from("audit_log").select("meta, created_at").eq("user_id", userId).eq("action", "ai.centro_ia").gte("created_at", desde).limit(300),
      db.from("sugerencias_app").select("titulo, estado").eq("user_id", userId).order("created_at", { ascending: false }).limit(40)
    ]);

    const porSeccion = new Map<string, number>();
    for (const v of (visitas ?? []) as { ruta: string }[]) {
      const s = `/${v.ruta.split("?")[0]!.split("/")[1] ?? ""}`;
      porSeccion.set(s, (porSeccion.get(s) ?? 0) + 1);
    }
    const pantallas = (manual?.rutas ?? []).filter((r) => r.tipo === "pantalla" && !r.ruta.includes("["));
    const sinVisitas = [...new Set(pantallas.map((r) => `/${r.ruta.split("/")[1] ?? ""}`))].filter((s) => s !== "/" && !porSeccion.has(s));
    const turnosFallidos = ((fallos ?? []) as { meta: { ok?: boolean; motivo?: string; llamadas?: { nombre: string; error: boolean }[] } }[])
      .flatMap((f) => [...(f.meta?.ok === false ? [`turno: ${f.meta.motivo ?? "?"}`] : []), ...(f.meta?.llamadas ?? []).filter((l) => l.error).map((l) => `herramienta ${l.nombre} falló`)])
      .slice(0, 60);

    const datos = {
      visitas_30_dias_por_seccion: Object.fromEntries([...porSeccion.entries()].sort((a, b) => b[1] - a[1])),
      secciones_sin_visitas_30_dias: sinVisitas,
      codigo_sin_usar: manual?.codigo_sin_usar ?? [],
      variables_sin_poner: (manual?.variables ?? []).filter((v) => !process.env[v]?.trim()),
      acciones_deshechas_o_rechazadas: acciones ?? [],
      fallos_de_la_ia: turnosFallidos,
      tus_propuestas_anteriores: previas ?? []
    };

    const r = await generarJsonDeepSeek({
      system: `${IDENTIDAD}\n\n${MODO_DESARROLLADOR}\n\nAhora escribes la nota SEMANAL para el desarrollador: corta, directa, en segunda persona («Oye, …»). Como mucho 3 sugerencias nuevas, solo las que los datos demuestran; no repitas las anteriores (sobre todo las descartadas). Si no hay nada que valga la pena, dilo en una línea y deja sugerencias vacío. Cada sugerencia es un encargo claro para Claude: qué, por qué y dónde.`,
      prompt: `Datos de los últimos 30 días, en json:\n${JSON.stringify(datos).slice(0, 30_000)}`,
      schema: {
        type: "OBJECT",
        properties: {
          nota: { type: "STRING", description: "El mensaje para la persona" },
          sugerencias: {
            type: "ARRAY",
            items: { type: "OBJECT", properties: { titulo: { type: "STRING" }, detalle: { type: "STRING" }, evidencia: { type: "OBJECT", properties: {} } } }
          }
        }
      },
      validate: (raw) => {
        const p = Salida.safeParse(raw);
        return p.success ? { ok: true, value: p.data } : { ok: false, reason: "La nota no tiene la forma esperada." };
      },
      maxTokens: 3000,
      modelo: config.modeloProfundo
    });
    if (!r.ok || !r.data) {
      console.warn("[centro-ia] nota de desarrollador:", r.reason);
      return 0;
    }

    const { data: mensaje } = await db
      .from("ai_chat_messages")
      .insert({ user_id: userId, role: "assistant", kind: "desarrollador", content: r.data.nota, leido_at: null })
      .select("id")
      .single();
    if (r.data.sugerencias.length) {
      await db.from("sugerencias_app").insert(
        r.data.sugerencias.map((s) => ({ user_id: userId, titulo: s.titulo, detalle: s.detalle, evidencia: { ...(s.evidencia ?? {}), nota: mensaje?.id ?? null }, estado: "nueva" }))
      );
    }
    return 1;
  } catch (e) {
    console.warn("[centro-ia] nota de desarrollador falló:", e);
    return 0;
  }
}
