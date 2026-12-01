// src/lib/centro/ia/acciones.ts
// La escritura directa de la IA, con barandillas, historial y Deshacer
// (spec §7.5–§7.6). SERVIDOR. Todo corre con la sesión de la persona: la RLS
// manda, y lo que la persona no puede tocar en la app, la IA tampoco.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  necesitaPermiso,
  resumenDeAccion,
  revisarEscritura,
  revisarReglas,
  siguienteConfianza,
  tipoDeAccion,
  type EstadoConfianza,
  type EventoConfianza,
  type OperacionIa
} from "@/lib/domain/centro/ia/barandillas.ts";
import type { MovimientoPuro } from "@/lib/domain/money/curva-inversion.ts";

// Las tablas se nombran en tiempo de ejecución: el cliente tipado no sirve.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, "public", any>;
type Fila = Record<string, unknown>;

export interface AccionPublica {
  id: string;
  tabla: string;
  operacion: OperacionIa;
  estado: "hecha" | "pendiente" | "deshecha" | "rechazada" | "caducada" | "fallida";
  resumen: string;
  filaId: string | null;
}

export type ResultadoEscritura =
  | { ok: true; accion: AccionPublica; fila: Fila | null; ignorados: string[] }
  | { ok: false; reason: string };

export interface ContextoAccion {
  db: Db;
  userId: string;
  mensajeId?: string | null;
  origen?: "turno" | "coach" | "boton";
  /** Tablas de dominios que la persona apagó en `ai_domains`. */
  tablasBloqueadas?: readonly string[];
}

function publica(r: { id: string; tabla: string; operacion: string; estado: string; resumen: string; fila_id: string | null }): AccionPublica {
  return { id: r.id, tabla: r.tabla, operacion: r.operacion as OperacionIa, estado: r.estado as AccionPublica["estado"], resumen: r.resumen, filaId: r.fila_id };
}

const COLUMNAS_ACCION = "id, tabla, operacion, estado, resumen, fila_id";

async function leerFila(db: Db, tabla: string, id: string): Promise<Fila | null> {
  const { data, error } = await db.from(tabla).select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Fila | null) ?? null;
}

async function leerConfianza(db: Db, userId: string, tipo: string): Promise<EstadoConfianza | null> {
  const { data } = await db.from("agente_confianza").select("aprobaciones_seguidas, directo").eq("user_id", userId).eq("tipo", tipo).maybeSingle();
  return (data as EstadoConfianza | null) ?? null;
}

export async function registrarConfianza(db: Db, userId: string, tipo: string, evento: EventoConfianza): Promise<void> {
  const siguiente = siguienteConfianza(await leerConfianza(db, userId, tipo), evento);
  const { error } = await db
    .from("agente_confianza")
    .upsert({ user_id: userId, tipo, ...siguiente, updated_at: new Date().toISOString() }, { onConflict: "user_id,tipo" });
  if (error) console.warn("[centro-ia] confianza:", error.message);
}

async function movimientosDe(db: Db, investmentId: unknown): Promise<MovimientoPuro[] | undefined> {
  if (typeof investmentId !== "string") return undefined;
  const { data } = await db.from("investment_movements").select("id, kind, amount, occurred_on, created_at").eq("investment_id", investmentId);
  return (data ?? []).map((m: Fila) => ({
    id: String(m.id),
    kind: m.kind as MovimientoPuro["kind"],
    amount: Number(m.amount),
    occurred_on: String(m.occurred_on),
    created_at: String(m.created_at)
  }));
}

/**
 * Las filas que un borrado se llevaría por `on delete cascade`, en orden
 * padre → hijo, para poder devolverlas al deshacer.
 */
async function capturarCascada(db: Db, tabla: string, padres: Fila[], profundidad = 0): Promise<{ tabla: string; filas: Fila[] }[]> {
  if (profundidad > 4 || !padres.length) return [];
  const { data: hijos, error } = await db.rpc("agente_hijos", { tabla });
  if (error) throw new Error(`No pude ver qué depende de ${tabla}: ${error.message}`);
  const salida: { tabla: string; filas: Fila[] }[] = [];
  for (const h of (hijos ?? []) as { hija: string; columna: string; columna_padre: string }[]) {
    const valores = padres.map((p) => p[h.columna_padre]).filter((v) => v !== null && v !== undefined);
    if (!valores.length) continue;
    const { data: filas, error: e2 } = await db.from(h.hija).select("*").in(h.columna, valores as string[]);
    if (e2) throw new Error(`No pude leer ${h.hija}: ${e2.message}`);
    if (!filas?.length) continue;
    salida.push({ tabla: h.hija, filas: filas as Fila[] });
    salida.push(...(await capturarCascada(db, h.hija, filas as Fila[], profundidad + 1)));
  }
  return salida;
}

/** Inserta con `user_id` si la tabla lo tiene; si no, sin él. */
async function insertar(db: Db, tabla: string, userId: string, campos: Fila): Promise<Fila> {
  const conUsuario = await db.from(tabla).insert({ ...campos, user_id: userId }).select("*").single();
  if (!conUsuario.error) return conUsuario.data as Fila;
  const sinColumna = conUsuario.error.code === "PGRST204" || /user_id/.test(conUsuario.error.message);
  if (!sinColumna) throw new Error(conUsuario.error.message);
  const r = await db.from(tabla).insert(campos).select("*").single();
  if (r.error) throw new Error(r.error.message);
  return r.data as Fila;
}

/** Hace la escritura de verdad. Devuelve lo necesario para deshacer. */
async function hacer(
  db: Db,
  userId: string,
  tabla: string,
  operacion: OperacionIa,
  filaId: string | null,
  campos: Fila,
  antes: Fila | null
): Promise<{ despues: Fila | null; cascada: { tabla: string; filas: Fila[] }[]; filaId: string | null }> {
  if (operacion === "crear") {
    const despues = await insertar(db, tabla, userId, campos);
    return { despues, cascada: [], filaId: despues.id != null ? String(despues.id) : null };
  }
  if (operacion === "editar") {
    const { data, error } = await db.from(tabla).update(campos).eq("id", filaId!).select("*").maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("La fila no se pudo cambiar (no existe o no tienes permiso).");
    return { despues: data as Fila, cascada: [], filaId };
  }
  const cascada = antes ? await capturarCascada(db, tabla, [antes]) : [];
  const { data, error } = await db.from(tabla).delete().eq("id", filaId!).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("La fila no se pudo borrar (no existe o no tienes permiso).");
  return { despues: null, cascada, filaId };
}

/**
 * La puerta única de `escribir`. Revisa, decide si pregunta, hace y apunta.
 * Nunca lanza.
 */
export async function escribir(ctx: ContextoAccion, peticion: { tabla?: unknown; operacion?: unknown; id?: unknown; campos?: unknown }): Promise<ResultadoEscritura> {
  const rev = revisarEscritura(peticion);
  if (!rev.ok) return rev;
  const { tabla, operacion, filaId, campos, ignorados } = rev;
  if (ctx.tablasBloqueadas?.includes(tabla)) return { ok: false, reason: `La persona apagó el acceso de la IA a ${tabla} (Configuración → IA).` };

  try {
    const antes = filaId ? await leerFila(ctx.db, tabla, filaId) : null;
    if (operacion !== "crear" && !antes) return { ok: false, reason: `No encontré la fila ${filaId} en ${tabla} (o no la puedes ver).` };

    const movimientos = tabla === "investment_movements" ? await movimientosDe(ctx.db, campos.investment_id ?? antes?.investment_id) : undefined;
    const reglas = revisarReglas(tabla, operacion, campos, { antes, movimientos });
    if (!reglas.ok) return reglas;

    const tipo = tipoDeAccion(tabla, operacion);
    const confianza = await leerConfianza(ctx.db, ctx.userId, tipo);
    const filaParaResumen = operacion === "crear" ? campos : { ...antes, ...campos };

    if (necesitaPermiso(tabla, operacion, confianza)) {
      const { data, error } = await ctx.db
        .from("agente_acciones")
        .insert({
          user_id: ctx.userId,
          mensaje_id: ctx.mensajeId ?? null,
          tabla,
          operacion,
          fila_id: filaId,
          antes,
          propuesta: { campos },
          estado: "pendiente",
          tipo,
          origen: ctx.origen ?? "turno",
          resumen: resumenDeAccion(tabla, operacion, filaParaResumen, true)
        })
        .select(COLUMNAS_ACCION)
        .single();
      if (error || !data) return { ok: false, reason: error?.message ?? "No pude guardar la acción pendiente." };
      return { ok: true, accion: publica(data), fila: null, ignorados };
    }

    const hecho = await hacer(ctx.db, ctx.userId, tabla, operacion, filaId, campos, antes);
    const { data, error } = await ctx.db
      .from("agente_acciones")
      .insert({
        user_id: ctx.userId,
        mensaje_id: ctx.mensajeId ?? null,
        tabla,
        operacion,
        fila_id: hecho.filaId,
        antes,
        despues: hecho.despues,
        cascada: hecho.cascada,
        estado: "hecha",
        tipo,
        origen: ctx.origen ?? "turno",
        resumen: resumenDeAccion(tabla, operacion, hecho.despues ?? antes, false),
        resuelta_at: new Date().toISOString()
      })
      .select(COLUMNAS_ACCION)
      .single();
    if (error || !data) {
      // La escritura ya ocurrió: se dice, no se esconde.
      console.warn("[centro-ia] acción hecha pero sin historial:", error?.message);
      return { ok: false, reason: `Lo hice, pero no pude apuntarlo en el historial (${error?.message ?? "?"}): no se podrá deshacer.` };
    }
    return { ok: true, accion: publica(data), fila: hecho.despues, ignorados };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "La escritura falló." };
  }
}

interface FilaAccion {
  id: string;
  user_id: string;
  tabla: string;
  operacion: OperacionIa;
  fila_id: string | null;
  antes: Fila | null;
  despues: Fila | null;
  cascada: { tabla: string; filas: Fila[] }[];
  propuesta: { campos?: Fila } | null;
  estado: AccionPublica["estado"];
  tipo: string;
  resumen: string;
}

async function leerAccion(db: Db, userId: string, id: string): Promise<FilaAccion | null> {
  const { data } = await db.from("agente_acciones").select("*").eq("id", id).eq("user_id", userId).maybeSingle();
  return (data as FilaAccion | null) ?? null;
}

const IGNORAR_AL_COMPARAR = new Set(["updated_at"]);

function igual(a: Fila | null, b: Fila | null): boolean {
  if (!a || !b) return a === b;
  const claves = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of claves) {
    if (IGNORAR_AL_COMPARAR.has(k)) continue;
    if (JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)) return false;
  }
  return true;
}

export type ResultadoResolver = { ok: true; accion: AccionPublica } | { ok: false; reason: string };

/** Deshace una acción hecha. Si la fila cambió después, avisa en vez de pisar. */
export async function deshacer(db: Db, userId: string, id: string): Promise<ResultadoResolver> {
  try {
    const a = await leerAccion(db, userId, id);
    if (!a) return { ok: false, reason: "No encontré esa acción." };
    if (a.estado !== "hecha") return { ok: false, reason: `Esa acción está ${a.estado}; solo se deshace una hecha.` };

    if (a.operacion === "crear" || a.operacion === "editar") {
      const actual = a.fila_id ? await leerFila(db, a.tabla, a.fila_id) : null;
      if (!actual) return { ok: false, reason: "La fila ya no existe; no hay nada que deshacer." };
      if (!igual(actual, a.despues)) return { ok: false, reason: "La fila cambió después de la acción; no la piso. Revísala a mano." };
      if (a.operacion === "crear") {
        const { error } = await db.from(a.tabla).delete().eq("id", a.fila_id!);
        if (error) return { ok: false, reason: error.message };
      } else {
        const restaurar: Fila = {};
        for (const [k, v] of Object.entries(a.antes ?? {})) {
          if (k === "id" || IGNORAR_AL_COMPARAR.has(k)) continue;
          if (JSON.stringify(v ?? null) !== JSON.stringify(a.despues?.[k] ?? null)) restaurar[k] = v;
        }
        if (Object.keys(restaurar).length) {
          const { error } = await db.from(a.tabla).update(restaurar).eq("id", a.fila_id!);
          if (error) return { ok: false, reason: error.message };
        }
      }
    } else {
      // Borrar: la fila y luego sus hijas, en el orden en que se capturaron.
      if (!a.antes) return { ok: false, reason: "No guardé la fila de antes; no se puede devolver." };
      const lotes = [{ tabla: a.tabla, filas: [a.antes] }, ...(a.cascada ?? [])];
      for (const lote of lotes) {
        const { error } = await db.from(lote.tabla).upsert(lote.filas, { onConflict: "id" });
        if (error) return { ok: false, reason: `Devolví hasta antes de ${lote.tabla}, que falló: ${error.message}` };
      }
    }

    const { data, error } = await db
      .from("agente_acciones")
      .update({ estado: "deshecha", resuelta_at: new Date().toISOString() })
      .eq("id", id)
      .select(COLUMNAS_ACCION)
      .single();
    if (error || !data) return { ok: false, reason: error?.message ?? "Deshecho, pero no pude apuntarlo." };
    await registrarConfianza(db, userId, a.tipo, "deshecha");
    return { ok: true, accion: publica(data) };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "No se pudo deshacer." };
  }
}

/** La persona aprueba una acción pendiente: se hace ahora, con su sesión. */
export async function aprobar(db: Db, userId: string, id: string): Promise<ResultadoResolver> {
  try {
    const a = await leerAccion(db, userId, id);
    if (!a) return { ok: false, reason: "No encontré esa acción." };
    if (a.estado !== "pendiente") return { ok: false, reason: `Esa acción ya está ${a.estado}.` };
    const campos = a.propuesta?.campos ?? {};
    // La fila pudo cambiar desde que se propuso: se relee y se revisan las reglas otra vez.
    const antes = a.fila_id ? await leerFila(db, a.tabla, a.fila_id) : null;
    if (a.operacion !== "crear" && !antes) return { ok: false, reason: "La fila ya no existe." };
    const movimientos = a.tabla === "investment_movements" ? await movimientosDe(db, campos.investment_id ?? antes?.investment_id) : undefined;
    const reglas = revisarReglas(a.tabla, a.operacion, campos, { antes, movimientos });
    if (!reglas.ok) return reglas;

    const hecho = await hacer(db, userId, a.tabla, a.operacion, a.fila_id, campos, antes);
    const { data, error } = await db
      .from("agente_acciones")
      .update({
        estado: "hecha",
        fila_id: hecho.filaId,
        antes,
        despues: hecho.despues,
        cascada: hecho.cascada,
        resumen: resumenDeAccion(a.tabla, a.operacion, hecho.despues ?? antes, false),
        resuelta_at: new Date().toISOString()
      })
      .eq("id", id)
      .select(COLUMNAS_ACCION)
      .single();
    if (error || !data) return { ok: false, reason: error?.message ?? "Hecho, pero no pude apuntarlo." };
    await registrarConfianza(db, userId, a.tipo, "aprobada");
    return { ok: true, accion: publica(data) };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "No se pudo aprobar." };
  }
}

export async function rechazar(db: Db, userId: string, id: string): Promise<ResultadoResolver> {
  const a = await leerAccion(db, userId, id);
  if (!a) return { ok: false, reason: "No encontré esa acción." };
  if (a.estado !== "pendiente") return { ok: false, reason: `Esa acción ya está ${a.estado}.` };
  const { data, error } = await db
    .from("agente_acciones")
    .update({ estado: "rechazada", resuelta_at: new Date().toISOString() })
    .eq("id", id)
    .select(COLUMNAS_ACCION)
    .single();
  if (error || !data) return { ok: false, reason: error?.message ?? "No pude apuntarlo." };
  await registrarConfianza(db, userId, a.tipo, "rechazada");
  return { ok: true, accion: publica(data) };
}

/** Los tipos que ya hace sola, para el historial. */
export async function tiposDeConfianza(db: Db, userId: string): Promise<{ tipo: string; aprobaciones_seguidas: number; directo: boolean }[]> {
  const { data } = await db.from("agente_confianza").select("tipo, aprobaciones_seguidas, directo").eq("user_id", userId).order("tipo");
  return (data ?? []) as { tipo: string; aprobaciones_seguidas: number; directo: boolean }[];
}

export async function quitarConfianza(db: Db, userId: string, tipo: string): Promise<void> {
  await db.from("agente_confianza").upsert({ user_id: userId, tipo, aprobaciones_seguidas: 0, directo: false, updated_at: new Date().toISOString() }, { onConflict: "user_id,tipo" });
}

export async function historial(db: Db, userId: string, limite = 50): Promise<(AccionPublica & { createdAt: string })[]> {
  const { data } = await db
    .from("agente_acciones")
    .select(`${COLUMNAS_ACCION}, created_at`)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limite);
  return ((data ?? []) as (Parameters<typeof publica>[0] & { created_at: string })[]).map((r) => ({ ...publica(r), createdAt: r.created_at }));
}

export async function accionesDeMensajes(db: Db, userId: string, mensajes: string[]): Promise<Map<string, AccionPublica[]>> {
  const mapa = new Map<string, AccionPublica[]>();
  if (!mensajes.length) return mapa;
  const { data } = await db
    .from("agente_acciones")
    .select(`${COLUMNAS_ACCION}, mensaje_id`)
    .eq("user_id", userId)
    .in("mensaje_id", mensajes)
    .order("created_at");
  for (const r of (data ?? []) as (Parameters<typeof publica>[0] & { mensaje_id: string })[]) {
    const lista = mapa.get(r.mensaje_id) ?? [];
    lista.push(publica(r));
    mapa.set(r.mensaje_id, lista);
  }
  return mapa;
}
