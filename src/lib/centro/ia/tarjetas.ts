// src/lib/centro/ia/tarjetas.ts
// Las tarjetas que la IA fija en el Centro (spec §7.7). SERVIDOR.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revisarSql } from "@/lib/domain/centro/ia/sql.ts";
import { seccionDeTarjeta, SECCIONES_DE_TARJETA, type SeccionDeTarjeta } from "@/lib/domain/centro/ia/mostrar.ts";
import { validarPorSeccion } from "@/lib/domain/centro/runtime/validador.ts";
import type { AnySection } from "@/lib/domain/centro/runtime/types.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, "public", any>;

export const MAX_TARJETAS = 8;

export async function consultar(db: Db, sql: string, bloqueadas: readonly string[] = []): Promise<{ ok: true; filas: Record<string, unknown>[] } | { ok: false; reason: string }> {
  const r = revisarSql(sql, bloqueadas);
  if (!r.ok) return r;
  const { data, error } = await db.rpc("agente_consultar", { consulta: r.sql });
  if (error) return { ok: false, reason: error.message };
  return { ok: true, filas: (data ?? []) as Record<string, unknown>[] };
}

interface FilaTarjeta {
  id: string;
  titulo: string;
  seccion: SeccionDeTarjeta;
  consulta: string;
  parametros: Record<string, unknown>;
  posicion: number;
}

/** Las tarjetas de la persona, ya hidratadas. Una que falla no sale (motivo al log). */
export async function tarjetasHidratadas(db: Db, userId: string, bloqueadas: readonly string[] = []): Promise<AnySection[]> {
  const { data } = await db.from("centro_tarjetas").select("id, titulo, seccion, consulta, parametros, posicion").eq("user_id", userId).order("posicion").limit(MAX_TARJETAS);
  const secciones = await Promise.all(
    ((data ?? []) as FilaTarjeta[]).map(async (t) => {
      const r = await consultar(db, t.consulta, bloqueadas);
      if (!r.ok) {
        console.warn(`[centro-ia] tarjeta «${t.titulo}» oculta: ${r.reason}`);
        return null;
      }
      const s = seccionDeTarjeta(t, r.filas);
      return s ? ({ ...s, title: t.titulo } as AnySection) : null;
    })
  );
  return validarPorSeccion(secciones.filter((s): s is AnySection => !!s), [], "centro-ia-tarjetas");
}

export async function fijarTarjeta(
  db: Db,
  userId: string,
  args: { titulo?: unknown; seccion?: unknown; consulta?: unknown; parametros?: unknown },
  bloqueadas: readonly string[] = []
): Promise<{ ok: true; id: string; vista: AnySection | null } | { ok: false; reason: string }> {
  const titulo = typeof args.titulo === "string" ? args.titulo.trim().slice(0, 80) : "";
  if (!titulo) return { ok: false, reason: "Falta el título." };
  const seccion = args.seccion as SeccionDeTarjeta;
  if (!SECCIONES_DE_TARJETA.includes(seccion)) return { ok: false, reason: `La sección es una de: ${SECCIONES_DE_TARJETA.join(", ")}.` };
  const prueba = await consultar(db, String(args.consulta ?? ""), bloqueadas);
  if (!prueba.ok) return { ok: false, reason: `La consulta no funciona: ${prueba.reason}` };
  const { count } = await db.from("centro_tarjetas").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if ((count ?? 0) >= MAX_TARJETAS) return { ok: false, reason: `Ya hay ${MAX_TARJETAS} tarjetas; quita una antes.` };
  const parametros = args.parametros && typeof args.parametros === "object" && !Array.isArray(args.parametros) ? args.parametros : {};
  const { data, error } = await db
    .from("centro_tarjetas")
    .insert({ user_id: userId, titulo, seccion, consulta: String(args.consulta).trim(), parametros, posicion: count ?? 0 })
    .select("id")
    .single();
  if (error || !data) return { ok: false, reason: error?.message ?? "No se pudo fijar." };
  return { ok: true, id: data.id as string, vista: seccionDeTarjeta({ id: data.id as string, titulo, seccion, parametros: parametros as Record<string, unknown> }, prueba.filas) };
}

export async function quitarTarjeta(db: Db, userId: string, id: string): Promise<{ ok: boolean; reason?: string }> {
  const { data, error } = await db.from("centro_tarjetas").delete().eq("id", id).eq("user_id", userId).select("id");
  if (error) return { ok: false, reason: error.message };
  return data?.length ? { ok: true } : { ok: false, reason: "No encontré esa tarjeta." };
}

export async function ordenarTarjetas(db: Db, userId: string, ids: string[]): Promise<{ ok: boolean }> {
  await Promise.all(ids.map((id, posicion) => db.from("centro_tarjetas").update({ posicion }).eq("id", id).eq("user_id", userId)));
  return { ok: true };
}

export async function listarTarjetas(db: Db, userId: string): Promise<{ id: string; titulo: string; seccion: string }[]> {
  const { data } = await db.from("centro_tarjetas").select("id, titulo, seccion").eq("user_id", userId).order("posicion");
  return (data ?? []) as { id: string; titulo: string; seccion: string }[];
}
