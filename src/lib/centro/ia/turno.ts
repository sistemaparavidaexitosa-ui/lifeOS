// src/lib/centro/ia/turno.ts
// Un turno de la IA del Centro sobre DeepSeek (spec 2026-11-30). SERVIDOR.
//
// Un solo agente con herramientas nativas: lee cualquier tabla con SQL de solo
// lectura, escribe directo con barandillas (historial + Deshacer), enseña
// secciones, fija tarjetas, recuerda, busca en internet y —solo con la cuenta
// del desarrollador— propone mejoras de la app.
//
// NUNCA LANZA (D-021): un fallo termina en la disculpa, con el motivo al log.
import "server-only";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { iaDeepSeek } from "@/config/env";
import { conversar, buscarEnWeb, leerPaginaWeb, type Mensaje } from "@/lib/ai/deepseek-provider";
import { prepararCerebro, type Cerebro } from "@/lib/ai-chat/cerebro";
import { getSessionUser } from "@/lib/data/session";
import { getUserTimeZone } from "@/lib/data/profile";
import { textoDelContexto, TABLAS_CONSULTABLES } from "@/lib/insights/context";
import { interpretarTurno } from "@/lib/centro/interprete/interpretar";
import { recordar } from "@/lib/centro/agente/pensar";
import { esDesarrollador } from "@/lib/domain/centro/ia/config.ts";
import { HERRAMIENTAS_BASE, HERRAMIENTAS_DESARROLLADOR } from "@/lib/domain/centro/ia/herramientas.ts";
import { sistemaDelCentro, esquemaEnLineas } from "@/lib/domain/centro/ia/prompt.ts";
import { seccionDeMostrar } from "@/lib/domain/centro/ia/mostrar.ts";
import { MAX_ESCRITURAS_POR_TURNO, TABLAS_DEL_AGENTE } from "@/lib/domain/centro/ia/barandillas.ts";
import { TABLAS_ILEGIBLES } from "@/lib/domain/centro/ia/sql.ts";
import { MEMORY_SCOPES, type MemoryScope } from "@/lib/domain/insights/memory.ts";
import { validarPorSeccion } from "@/lib/domain/centro/runtime/validador.ts";
import type { AnySection } from "@/lib/domain/centro/runtime/types.ts";
import type { Domain } from "@/lib/domain/insights/types.ts";
import { escribir, deshacer, aprobar, rechazar, type AccionPublica } from "./acciones";
import { consultar, fijarTarjeta, quitarTarjeta, ordenarTarjetas } from "./tarjetas";
import { cargarHilo, guardarMensaje, historiaParaModelo } from "./hilo";
import { parteDelManual } from "./manual";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, "public", any>;

export const DISCULPA_IA = "No pude pensar esto ahora; inténtalo de nuevo.";

/** Margen bajo los 60 s de `maxDuration` de la ruta. */
const PRESUPUESTO_MS = 50_000;
const MAX_RONDAS = 10;

export interface TurnoIA {
  id: string;
  texto: string;
  secciones: AnySection[];
  acciones: AccionPublica[];
}

/** Las tablas de dominios que la persona apagó en `ai_domains`. */
export function tablasBloqueadas(dominios: readonly Domain[]): string[] {
  return Object.entries(TABLAS_CONSULTABLES)
    .filter(([, meta]) => !dominios.includes((meta as { domain: Domain }).domain))
    .map(([t]) => t);
}

let esquemaCache: { en: number; mapa: { tabla: string; columnas: string[] }[] } | null = null;

async function esquemaCorto(db: Db): Promise<{ tabla: string; columnas: string[] }[]> {
  if (esquemaCache && Date.now() - esquemaCache.en < 10 * 60_000) return esquemaCache.mapa;
  const { data, error } = await db.rpc("agente_esquema", { tablas: null });
  if (error) {
    console.warn("[centro-ia] esquema:", error.message);
    return [];
  }
  esquemaCache = { en: Date.now(), mapa: (data ?? []) as { tabla: string; columnas: string[] }[] };
  return esquemaCache.mapa;
}

async function sugerenciasPrevias(db: Db, userId: string): Promise<string> {
  const { data } = await db.from("sugerencias_app").select("id, titulo, estado, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(25);
  return ((data ?? []) as { id: string; titulo: string; estado: string; created_at: string }[])
    .map((s) => `- [${s.estado}] ${s.titulo} (id ${s.id}, ${s.created_at.slice(0, 10)})`)
    .join("\n");
}

interface Estado {
  cerebro: Cerebro;
  db: Db;
  mensajeId: string;
  bloqueadas: string[];
  desarrollador: boolean;
  secciones: AnySection[];
  acciones: AccionPublica[];
  escrituras: number;
  busquedas: string[];
}

/** Ejecuta una herramienta. Lo que devuelve es lo que lee el modelo. */
async function ejecutar(e: Estado, nombre: string, args: Record<string, unknown>): Promise<unknown> {
  const { db } = e;
  const userId = e.cerebro.user.id;
  switch (nombre) {
    case "esquema": {
      const tablas = (Array.isArray(args.tablas) ? args.tablas : []).map(String).slice(0, 8);
      const { data, error } = await db.rpc("agente_esquema", { tablas });
      return error ? { error: error.message } : data;
    }
    case "consultar_sql": {
      const r = await consultar(db, String(args.sql ?? ""), [...e.bloqueadas]);
      return r.ok ? { filas: r.filas, n: r.filas.length } : { error: r.reason };
    }
    case "escribir": {
      if (e.escrituras >= MAX_ESCRITURAS_POR_TURNO) return { error: `Tope de ${MAX_ESCRITURAS_POR_TURNO} escrituras por turno.` };
      e.escrituras += 1;
      const r = await escribir({ db, userId, mensajeId: e.mensajeId, origen: "turno", tablasBloqueadas: e.bloqueadas }, args);
      if (!r.ok) return { error: r.reason };
      e.acciones.push(r.accion);
      return {
        accion: r.accion,
        fila: r.fila,
        ...(r.accion.estado === "pendiente" ? { nota: "Queda PENDIENTE: pide a la persona que la apruebe." } : {}),
        ...(r.ignorados.length ? { ignorados: r.ignorados } : {})
      };
    }
    case "deshacer":
    case "aprobar":
    case "rechazar": {
      const f = nombre === "deshacer" ? deshacer : nombre === "aprobar" ? aprobar : rechazar;
      const r = await f(db, userId, String(args.accion_id ?? ""));
      if (!r.ok) return { error: r.reason };
      e.acciones.push(r.accion);
      return { accion: r.accion };
    }
    case "mostrar": {
      const s = seccionDeMostrar(args, `s${e.secciones.length}-${e.mensajeId.slice(0, 8)}`);
      if (!s) return { error: "No había nada que pintar con esos datos." };
      e.secciones.push(s);
      return { ok: true, nota: "Se enseña debajo de tu respuesta; no repitas sus cifras en el texto." };
    }
    case "fijar_tarjeta": {
      const r = await fijarTarjeta(db, userId, args, e.bloqueadas);
      if (!r.ok) return { error: r.reason };
      if (r.vista) e.secciones.push({ ...r.vista, id: `fijada-${r.id}` } as AnySection);
      return { ok: true, id: r.id, nota: "Fijada en el Centro; se recalcula al abrirlo." };
    }
    case "quitar_tarjeta":
      return quitarTarjeta(db, userId, String(args.id ?? ""));
    case "ordenar_tarjetas":
      return ordenarTarjetas(db, userId, (Array.isArray(args.ids) ? args.ids : []).map(String));
    case "recordar": {
      const texto = String(args.texto ?? "").trim();
      const ambito = (MEMORY_SCOPES as readonly string[]).includes(String(args.ambito)) ? (args.ambito as MemoryScope) : "preference";
      if (!texto) return { error: "Falta el texto." };
      await recordar({ texto, ambito }, e.cerebro);
      return { ok: true };
    }
    case "buscar_web": {
      const consulta = String(args.consulta ?? "").trim();
      if (!consulta) return { error: "Falta la consulta." };
      e.busquedas.push(consulta);
      const r = await buscarEnWeb(consulta);
      return r.ok ? { resultados: r.resultados } : { error: r.reason };
    }
    case "leer_pagina": {
      const url = String(args.url ?? "");
      if (!/^https?:\/\//i.test(url)) return { error: "Solo URLs http(s)." };
      const r = await leerPaginaWeb(url);
      return r.ok ? r : { error: r.reason };
    }
    case "leer_manual":
      if (!e.desarrollador) return { error: "No disponible." };
      return parteDelManual(typeof args.parte === "string" ? args.parte : undefined);
    case "proponer_mejora": {
      if (!e.desarrollador) return { error: "No disponible." };
      const titulo = String(args.titulo ?? "").trim().slice(0, 160);
      if (!titulo) return { error: "Falta el título." };
      const { data, error } = await db
        .from("sugerencias_app")
        .insert({
          user_id: userId,
          titulo,
          detalle: String(args.detalle ?? "").slice(0, 8000),
          evidencia: args.evidencia && typeof args.evidencia === "object" ? args.evidencia : {},
          estado: args.aceptada === true ? "aceptada" : "nueva"
        })
        .select("id, estado")
        .single();
      return error ? { error: error.message } : { ok: true, ...data, nota: "Claude la verá con `pnpm sugerencias`." };
    }
    case "marcar_mejora": {
      if (!e.desarrollador) return { error: "No disponible." };
      const estado = String(args.estado);
      if (!["nueva", "aceptada", "descartada", "hecha"].includes(estado)) return { error: "Estado inválido." };
      const { data, error } = await db
        .from("sugerencias_app")
        .update({ estado, updated_at: new Date().toISOString() })
        .eq("id", String(args.id ?? ""))
        .eq("user_id", userId)
        .select("id");
      return error ? { error: error.message } : data?.length ? { ok: true } : { error: "No encontré esa mejora." };
    }
    default:
      return { error: `No existe la herramienta «${nombre}».` };
  }
}

/** Un turno entero. `modo: "ia"` se salta el intérprete sin IA (D-205). */
export async function pensarTurnoIA(input: { texto: string; modo?: "auto" | "ia" }): Promise<TurnoIA> {
  const mensajeId = randomUUID();
  const inicio = Date.now();
  try {
    const config = iaDeepSeek();
    const [cerebro, usuario, zona] = await Promise.all([prepararCerebro(), getSessionUser(), getUserTimeZone()]);
    if (!cerebro || !usuario) return { id: mensajeId, texto: DISCULPA_IA, secciones: [], acciones: [] };
    const db = cerebro.supabase as unknown as Db;
    const userId = cerebro.user.id;

    // D-205: lo obvio, sin modelo. Se guarda igual en el hilo.
    if (input.modo !== "ia") {
      const interpretado = await interpretarTurno(input.texto, cerebro);
      if (interpretado) {
        await guardarMensaje(db, { userId, rol: "persona", texto: input.texto });
        await guardarMensaje(db, { id: mensajeId, userId, rol: "agente", texto: interpretado.texto, secciones: interpretado.secciones });
        return { id: mensajeId, ...interpretado, acciones: [] };
      }
    }

    const desarrollador = esDesarrollador(config, usuario.email);
    const bloqueadas = tablasBloqueadas(cerebro.dominios);
    const [hilo, mapa, previas] = await Promise.all([
      cargarHilo(db, userId, 30),
      esquemaCorto(db),
      desarrollador ? sugerenciasPrevias(db, userId) : Promise.resolve("")
    ]);
    await guardarMensaje(db, { userId, rol: "persona", texto: input.texto });

    const nombre = (usuario.user_metadata?.full_name as string | undefined) ?? (usuario.user_metadata?.name as string | undefined) ?? null;
    const sistema = sistemaDelCentro({
      hoy: cerebro.today,
      zonaHoraria: zona,
      moneda: cerebro.moneda,
      nombre,
      esquemaCorto: esquemaEnLineas(mapa, [...TABLAS_ILEGIBLES, ...bloqueadas, ...TABLAS_DEL_AGENTE.filter((t) => t !== "agente_acciones")]),
      contexto: textoDelContexto(cerebro.context),
      desarrollador,
      sugerenciasPrevias: previas,
      tablasBloqueadas: bloqueadas
    });

    const mensajes: Mensaje[] = [{ role: "system", content: sistema }, ...historiaParaModelo(hilo), { role: "user", content: input.texto }];
    const estado: Estado = { cerebro, db, mensajeId, bloqueadas, desarrollador, secciones: [], acciones: [], escrituras: 0, busquedas: [] };

    const r = await conversar({
      mensajes,
      herramientas: desarrollador ? [...HERRAMIENTAS_BASE, ...HERRAMIENTAS_DESARROLLADOR] : HERRAMIENTAS_BASE,
      ejecutar: (n, a) => ejecutar(estado, n, a),
      maxRondas: MAX_RONDAS,
      hastaMs: inicio + PRESUPUESTO_MS,
      pensar: false
    });

    const texto = r.ok ? r.texto : estado.acciones.length ? "Hice lo que ves abajo, pero no alcancé a terminar de responder." : DISCULPA_IA;
    if (!r.ok) console.warn("[centro-ia] el modelo no contestó:", r.reason);
    const secciones = validarPorSeccion(estado.secciones, [], "centro-ia");
    await guardarMensaje(db, { id: mensajeId, userId, rol: "agente", texto, secciones });

    after(async () => {
      await db.from("audit_log").insert({
        user_id: userId,
        action: "ai.centro_ia",
        object: "centro",
        meta: {
          modelo: r.modelo,
          ok: r.ok,
          motivo: r.ok ? null : r.reason,
          rondas: r.rondas,
          ms: Date.now() - inicio,
          llamadas: r.llamadas,
          acciones: estado.acciones.map((a) => ({ id: a.id, tabla: a.tabla, operacion: a.operacion, estado: a.estado })),
          busquedas: estado.busquedas
        }
      });
    });

    return { id: mensajeId, texto, secciones, acciones: estado.acciones };
  } catch (e) {
    console.warn("[centro-ia] el turno falló:", e);
    return { id: mensajeId, texto: DISCULPA_IA, secciones: [], acciones: [] };
  }
}
