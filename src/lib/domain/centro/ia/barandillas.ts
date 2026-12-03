// src/lib/domain/centro/ia/barandillas.ts
// Las barandillas de la escritura directa (spec §7.5–§7.6). Puro y probado en
// tests/domain/centro-ia-barandillas.test.ts.
//
// Las reglas de negocio de esta app viven en el código, NO en la base
// (verificado: los triggers son del grafo, del resumen de inversiones y de
// `updated_at`). Por eso esta puerta es la única defensa: todo `escribir` de la
// IA pasa por aquí.

import { TABLAS_PROHIBIDAS } from "../escritura/registro.ts";
import { TASK_TRANSITIONS } from "../../task-state.ts";
import { retiroPermitido, borradoPermitido, type MovimientoPuro } from "../../money/curva-inversion.ts";

export const OPERACIONES_IA = ["crear", "editar", "borrar"] as const;
export type OperacionIa = (typeof OPERACIONES_IA)[number];

/** Las tablas propias de este proyecto: se escriben solo por sus herramientas. */
export const TABLAS_DEL_AGENTE: readonly string[] = ["agente_acciones", "agente_confianza", "centro_tarjetas", "sugerencias_app"];

/** Nunca se escriben con `escribir`. */
export const TABLAS_NUNCA: readonly string[] = [...TABLAS_PROHIBIDAS, ...TABLAS_DEL_AGENTE];

/** Columnas que la IA no puede fijar ni cambiar: las pone el servidor. */
export const COLUMNAS_PROTEGIDAS: readonly string[] = ["id", "user_id", "created_at", "updated_at"];
/** Además, al editar: una fila no se muda de espacio desde el Centro. */
export const COLUMNAS_FIJAS_AL_EDITAR: readonly string[] = ["workspace_id"];

/** Tablas de dinero: piden permiso hasta ganarse la confianza (spec §7.6). */
export const TABLAS_DINERO: readonly string[] = [
  "accounts",
  "budgets",
  "budget_carryovers",
  "categories",
  "journal_entries",
  "journal_lines",
  "savings_goals",
  "financial_goals",
  "investments",
  "investment_movements",
  "assets",
  "liabilities",
  "debts",
  "debt_adjustments",
  "cashback_cards",
  "cashback_redemptions",
  "watchlist"
];

/** Aprobaciones seguidas sin deshacer para que un tipo pase a directo. Decisión de Claude. */
export const UMBRAL_CONFIANZA = 5;

export const MAX_ESCRITURAS_POR_TURNO = 12;

export function tipoDeAccion(tabla: string, operacion: OperacionIa): string {
  return `${tabla}:${operacion}`;
}

export function esTablaDeDinero(tabla: string): boolean {
  return TABLAS_DINERO.includes(tabla);
}

export interface EstadoConfianza {
  aprobaciones_seguidas: number;
  directo: boolean;
}

/** ¿Hay que preguntar antes de hacer esto? */
export function necesitaPermiso(tabla: string, operacion: OperacionIa, confianza: EstadoConfianza | null): boolean {
  const delicada = operacion === "borrar" || esTablaDeDinero(tabla);
  if (!delicada) return false;
  return !confianza?.directo;
}

export type EventoConfianza = "aprobada" | "deshecha" | "rechazada";

/** Cómo cambia la confianza de un tipo tras un evento. */
export function siguienteConfianza(actual: EstadoConfianza | null, evento: EventoConfianza): EstadoConfianza {
  const base = actual ?? { aprobaciones_seguidas: 0, directo: false };
  if (evento === "aprobada") {
    const n = base.aprobaciones_seguidas + 1;
    return { aprobaciones_seguidas: n, directo: base.directo || n >= UMBRAL_CONFIANZA };
  }
  return { aprobaciones_seguidas: 0, directo: false };
}

const NOMBRE_TABLA = /^[a-z_][a-z0-9_]{0,62}$/;

export type RevisionEscritura =
  | { ok: true; tabla: string; operacion: OperacionIa; filaId: string | null; campos: Record<string, unknown>; ignorados: string[] }
  | { ok: false; reason: string };

/**
 * La forma de una petición de escritura: tabla escribible, operación válida,
 * id cuando hace falta, columnas protegidas fuera.
 */
export function revisarEscritura(entrada: { tabla?: unknown; operacion?: unknown; id?: unknown; campos?: unknown }): RevisionEscritura {
  const tabla = typeof entrada.tabla === "string" ? entrada.tabla.trim().toLowerCase() : "";
  if (!NOMBRE_TABLA.test(tabla)) return { ok: false, reason: "Nombre de tabla inválido." };
  if (TABLAS_NUNCA.includes(tabla)) return { ok: false, reason: `La tabla «${tabla}» no se puede escribir desde el Centro.` };
  const operacion = entrada.operacion;
  if (operacion !== "crear" && operacion !== "editar" && operacion !== "borrar") return { ok: false, reason: "La operación es crear, editar o borrar." };
  const filaId = typeof entrada.id === "string" && entrada.id.trim() ? entrada.id.trim() : null;
  if (operacion !== "crear" && !filaId) return { ok: false, reason: `Para ${operacion} hace falta el id de la fila.` };
  const crudos = entrada.campos && typeof entrada.campos === "object" && !Array.isArray(entrada.campos) ? (entrada.campos as Record<string, unknown>) : {};
  if (operacion !== "borrar" && !Object.keys(crudos).length) return { ok: false, reason: "Faltan los campos." };
  const campos: Record<string, unknown> = {};
  const ignorados: string[] = [];
  for (const [k, v] of Object.entries(crudos)) {
    const fija = operacion === "editar" && COLUMNAS_FIJAS_AL_EDITAR.includes(k);
    if (COLUMNAS_PROTEGIDAS.includes(k) || fija || !NOMBRE_TABLA.test(k)) ignorados.push(k);
    else campos[k] = v;
  }
  if (operacion !== "borrar" && !Object.keys(campos).length) return { ok: false, reason: `Solo traía columnas protegidas (${ignorados.join(", ")}).` };
  return { ok: true, tabla, operacion, filaId, campos, ignorados };
}

export interface ContextoReglas {
  /** La fila actual (editar/borrar). */
  antes: Record<string, unknown> | null;
  /** Movimientos de la inversión afectada (solo investment_movements). */
  movimientos?: MovimientoPuro[];
}

/**
 * Las reglas de negocio que la base no garantiza. Lista cerrada y extensible:
 * cada regla que se añade aquí es una que la app ya aplica en sus formularios.
 */
export function revisarReglas(tabla: string, operacion: OperacionIa, campos: Record<string, unknown>, ctx: ContextoReglas): { ok: true } | { ok: false; reason: string } {
  if (tabla === "tasks" && "status" in campos) {
    const a = campos.status;
    const de = (ctx.antes?.status as string | undefined) ?? null;
    if (operacion === "crear") {
      if (a !== "Pending" && a !== "InProgress") return { ok: false, reason: "Una tarea nueva nace Pending o InProgress." };
    } else if (de && a !== de) {
      const permitidos = (TASK_TRANSITIONS as Record<string, string[]>)[de] ?? [];
      if (!permitidos.includes(String(a))) {
        return { ok: false, reason: `Una tarea no pasa de ${de} a ${String(a)}. Pasos permitidos desde ${de}: ${permitidos.join(", ") || "ninguno"}. Encadena los pasos.` };
      }
    }
  }

  if (tabla === "investment_movements" && ctx.movimientos) {
    if (operacion === "borrar" && ctx.antes?.id && !borradoPermitido(ctx.movimientos, String(ctx.antes.id))) {
      return { ok: false, reason: "Borrar ese movimiento dejaría la posición en negativo (D-200)." };
    }
    const kind = (campos.kind ?? ctx.antes?.kind) as string | undefined;
    if (operacion !== "borrar" && kind === "retiro") {
      const amount = Number(campos.amount ?? ctx.antes?.amount);
      const occurred_on = String(campos.occurred_on ?? ctx.antes?.occurred_on ?? "");
      const sinEste = ctx.antes?.id ? ctx.movimientos.filter((m) => m.id !== ctx.antes!.id) : ctx.movimientos;
      if (!(amount > 0) || !occurred_on || !retiroPermitido(sinEste, { amount, occurred_on })) {
        return { ok: false, reason: "Ese retiro dejaría la posición en negativo (D-200)." };
      }
    }
  }

  for (const k of ["amount", "monto", "balance"]) {
    if (k in campos && campos[k] !== null && !Number.isFinite(Number(campos[k]))) {
      return { ok: false, reason: `«${k}» tiene que ser un número.` };
    }
  }
  return { ok: true };
}

/** Una línea para el hilo: «Creé la tarea Comprar pan». */
export function resumenDeAccion(tabla: string, operacion: OperacionIa, fila: Record<string, unknown> | null, pendiente: boolean): string {
  const nombre = fila ? (["title", "name", "titulo", "text", "description", "note"].map((k) => fila[k]).find((v) => typeof v === "string" && v.trim()) as string | undefined) : undefined;
  const que = nombre ? `«${nombre.slice(0, 80)}»` : "una fila";
  const verbo = pendiente ? { crear: "¿Creo", editar: "¿Cambio", borrar: "¿Borro" }[operacion] : { crear: "Creé", editar: "Cambié", borrar: "Borré" }[operacion];
  return `${verbo} ${que} en ${tabla}${pendiente ? "?" : "."}`;
}
