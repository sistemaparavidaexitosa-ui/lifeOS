// src/lib/domain/money/analisis-gasto.ts
// D-224: el análisis del comportamiento de gasto. Puro, sin IA, probado en
// tests/domain/analisis-gasto.test.ts.
//
// Lee el LEDGER, no el presupuesto: un gasto sin línea de presupuesto también
// es comportamiento (y justo el que nadie mira). El presupuesto solo entra
// para decir qué categorías quedan fuera de él.
//
// La unidad es la quincena de calendario (D-076). «De costumbre» es el
// promedio de las quincenas anteriores que ya tenían registros: con historial
// corto se dice, en vez de inventar una tendencia.

import { round2 } from "../budget.ts";
import { addDaysISO, diffDays } from "../datetime.ts";
import { shiftQuincena, type Quincena } from "../quincena.ts";
import type { JournalEntryLike } from "../types.ts";

export const SIN_CATEGORIA = "Sin categoría";
export const TITULAR = "Titular / hogar";
/** Quincenas anteriores que se comparan. Seis = tres meses. */
export const VENTANA = 6;
/** Con menos quincenas previas que esto, las comparaciones son orientativas. */
export const HISTORIAL_MINIMO = 3;
/** Un concepto que aparece al menos estas veces en la ventana es un hábito. */
export const MIN_REPETICIONES = 3;
const MAX_REPETIDOS = 8;
const CATEGORIAS_DE_DEUDA = new Set(["deuda", "deudas"]);
/** Tramos de la quincena: el arranque (cerca del día de pago), la mitad y el cierre. */
export const TRAMOS = ["Días 1–5", "Días 6–10", "Días 11 al cierre"] as const;
const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"] as const;

export interface Gasto {
  id: string;
  date: string;
  category: string;
  memo: string;
  amount: number;
  debtId: string | null;
  familyMemberId: string | null;
}

/** Lo mínimo de un asiento para volverlo gasto. */
export interface AsientoDeGasto extends JournalEntryLike {
  memo?: string | null;
  debtId?: string | null;
  familyMemberId?: string | null;
}

/**
 * Los gastos del ledger. Fuera: reversados, y las reversiones (salen como
 * `expense` pero con líneas positivas, así que su monto de gasto es 0) — la
 * misma regla que `periodStats`.
 */
export function gastosDelLedger(asientos: AsientoDeGasto[]): Gasto[] {
  const out: Gasto[] = [];
  for (const e of asientos) {
    if (e.type !== "expense" || e.status === "Reversed") continue;
    const amount = round2(e.lines.reduce((s, l) => s + Math.max(0, -l.amount), 0));
    if (amount <= 0) continue;
    out.push({
      id: e.id,
      date: e.date,
      category: e.category?.trim() || SIN_CATEGORIA,
      memo: (e.memo ?? "").trim(),
      amount,
      debtId: e.debtId ?? null,
      familyMemberId: e.familyMemberId ?? null
    });
  }
  return out;
}

export interface CategoriaAnalizada {
  nombre: string;
  total: number;
  /** % del gasto de la quincena. */
  pct: number;
  n: number;
  /** Promedio en las quincenas previas con datos; null sin historial. */
  promedio: number | null;
  /** % contra el promedio; null si no hay promedio o es 0. */
  delta: number | null;
  presupuestada: boolean;
}

export interface Repetido {
  concepto: string;
  categoria: string;
  n: number;
  total: number;
  ticket: number;
  /** Cuánto suma, al ritmo de la ventana, en una quincena. */
  porQuincena: number;
}

export interface Ritmo {
  /** Día de la quincena (1 = primer día). */
  dia: number;
  dias: number;
  /** Al ritmo de hoy, cuánto se gastaría en toda la quincena. */
  proyeccion: number;
  /** La proyección contra una quincena completa de costumbre. */
  deltaProyeccion: number | null;
}

export interface Reparto {
  etiqueta: string;
  total: number;
  pct: number;
}

export interface AnalisisDeGasto {
  quincena: Quincena;
  vigente: boolean;
  total: number;
  n: number;
  ticket: number;
  /** Quincenas previas (hasta VENTANA) desde el primer gasto registrado. */
  historial: number;
  historialCorto: boolean;
  /**
   * De costumbre, A LA MISMA ALTURA: en una quincena en curso, lo que se
   * llevaba al mismo día en las previas; en una cerrada, la quincena entera.
   * Comparar cuatro días contra quincenas completas siempre daba «gastas menos».
   */
  promedio: number | null;
  delta: number | null;
  /** Día hasta el que se compara (quincena en curso); null si es una cerrada. */
  corteDia: number | null;
  /** Una quincena completa de costumbre. */
  promedioCompleto: number | null;
  /** Totales de las previas, de la más vieja a la más reciente, más la vista. */
  serie: { key: string; label: string; total: number; vista: boolean }[];
  ritmo: Ritmo | null;
  categorias: CategoriaAnalizada[];
  sinCategoria: number;
  repetidos: Repetido[];
  porDiaSemana: Reparto[];
  porTramo: Reparto[];
  deuda: { consumo: number; deuda: number };
  porMiembro: Reparto[];
  fueraDePresupuesto: { total: number; categorias: string[] };
}

const norm = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9ñ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const pct = (parte: number, todo: number) => (todo > 0 ? round2((parte / todo) * 100) : 0);
const deltaPct = (actual: number, base: number | null) => (base && base > 0 ? round2(((actual - base) / base) * 100) : null);
const suma = (gs: Gasto[]) => round2(gs.reduce((s, g) => s + g.amount, 0));
const dentro = (g: Gasto, desde: string, hasta: string) => g.date >= desde && g.date <= hasta;

function diaDeLaSemana(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

function reparto(grupos: Map<string, number>, total: number, orden?: readonly string[]): Reparto[] {
  const filas = [...grupos.entries()].map(([etiqueta, t]) => ({ etiqueta, total: round2(t), pct: pct(t, total) }));
  if (orden) return orden.map((e) => filas.find((f) => f.etiqueta === e) ?? { etiqueta: e, total: 0, pct: 0 });
  return filas.sort((a, b) => b.total - a.total);
}

export interface EntradaDelAnalisis {
  gastos: Gasto[];
  quincena: Quincena;
  hoy: string;
  /** Categorías con línea de presupuesto. */
  presupuestadas: readonly string[];
  /** id → nombre de los miembros de la familia. */
  miembros?: ReadonlyMap<string, string>;
}

export function analizarGasto({ gastos, quincena, hoy, presupuestadas, miembros }: EntradaDelAnalisis): AnalisisDeGasto {
  const vigente = hoy >= quincena.fromISO && hoy <= quincena.toISO;
  // Una quincena vigente se mide hasta hoy (lo de después no existe todavía).
  const hasta = vigente ? hoy : quincena.toISO;
  const actuales = gastos.filter((g) => dentro(g, quincena.fromISO, hasta));
  const total = suma(actuales);

  // Previas: solo desde la quincena del primer gasto. Antes no había registro,
  // y contar esas quincenas como «0» hundiría el promedio.
  const primera = gastos.reduce<string | null>((m, g) => (m === null || g.date < m ? g.date : m), null);
  const previas: Quincena[] = [];
  for (let i = 1; i <= VENTANA; i++) {
    const q = shiftQuincena(quincena, -i);
    if (primera === null || q.toISO < primera) break;
    previas.push(q);
  }
  const previasGastos = previas.map((q) => gastos.filter((g) => dentro(g, q.fromISO, q.toISO)));
  const totalesPrevias = previasGastos.map(suma);
  const historial = previas.length;
  const media = (xs: number[]) => (historial ? round2(xs.reduce((s, t) => s + t, 0) / historial) : null);
  const promedioCompleto = media(totalesPrevias);
  // En curso: cada previa se corta al mismo día de la quincena que hoy.
  const k = diffDays(quincena.fromISO, hasta);
  const alCorte = previas.map((q, i) => {
    if (!vigente) return previasGastos[i]!;
    const c = addDaysISO(q.fromISO, k);
    const corte = c > q.toISO ? q.toISO : c;
    return previasGastos[i]!.filter((g) => g.date <= corte);
  });
  const promedio = media(alCorte.map(suma));

  const serie = [
    ...previas
      .map((q, i) => ({ key: q.key, label: q.label, total: totalesPrevias[i]!, vista: false }))
      .reverse(),
    { key: quincena.key, label: quincena.label, total, vista: true }
  ];

  // Ritmo: a este paso, ¿en cuánto cierra la quincena?
  let ritmo: Ritmo | null = null;
  if (vigente) {
    const dias = diffDays(quincena.fromISO, quincena.toISO) + 1;
    const proyeccion = round2((total / (k + 1)) * dias);
    ritmo = { dia: k + 1, dias, proyeccion, deltaProyeccion: deltaPct(proyeccion, promedioCompleto) };
  }

  // Categorías.
  const presu = new Set(presupuestadas.map(norm));
  const porCat = new Map<string, Gasto[]>();
  for (const g of actuales) porCat.set(g.category, [...(porCat.get(g.category) ?? []), g]);
  const nombresCat = new Set([...porCat.keys()]);
  const categorias: CategoriaAnalizada[] = [...nombresCat]
    .map((nombre) => {
      const gs = porCat.get(nombre) ?? [];
      const t = suma(gs);
      const prom = media(alCorte.map((pg) => suma(pg.filter((g) => g.category === nombre))));
      return {
        nombre,
        total: t,
        pct: pct(t, total),
        n: gs.length,
        promedio: prom,
        delta: deltaPct(t, prom),
        presupuestada: nombre !== SIN_CATEGORIA && presu.has(norm(nombre))
      };
    })
    .sort((a, b) => b.total - a.total);

  // Lo que se repite: en la vista y sus previas, por concepto.
  const ventana = [...actuales, ...previasGastos.flat()];
  const porConcepto = new Map<string, Gasto[]>();
  for (const g of ventana) {
    const c = norm(g.memo);
    if (!c) continue;
    porConcepto.set(c, [...(porConcepto.get(c) ?? []), g]);
  }
  const quincenasEnVentana = historial + 1;
  const repetidos: Repetido[] = [...porConcepto.values()]
    .filter((gs) => gs.length >= MIN_REPETICIONES)
    .map((gs) => {
      const reciente = gs.reduce((a, b) => (b.date > a.date ? b : a));
      const t = suma(gs);
      return {
        concepto: reciente.memo,
        categoria: reciente.category,
        n: gs.length,
        total: t,
        ticket: round2(t / gs.length),
        porQuincena: round2(t / quincenasEnVentana)
      };
    })
    .sort((a, b) => b.total - a.total)
    .slice(0, MAX_REPETIDOS);

  // Calendario: en toda la ventana, que una sola quincena dice poco.
  const totalVentana = suma(ventana);
  const semana = new Map<string, number>();
  const tramos = new Map<string, number>();
  for (const g of ventana) {
    const d = DIAS[diaDeLaSemana(g.date)]!;
    semana.set(d, (semana.get(d) ?? 0) + g.amount);
    const dia = Number(g.date.slice(8, 10));
    const relativo = dia > 15 ? dia - 15 : dia;
    const tramo = relativo <= 5 ? TRAMOS[0] : relativo <= 10 ? TRAMOS[1] : TRAMOS[2];
    tramos.set(tramo, (tramos.get(tramo) ?? 0) + g.amount);
  }
  const ordenSemana = [...DIAS.slice(1), DIAS[0]];

  // Para qué y para quién (la quincena vista).
  const esDeuda = (g: Gasto) => g.debtId !== null || CATEGORIAS_DE_DEUDA.has(norm(g.category));
  const deuda = suma(actuales.filter(esDeuda));
  const miembro = new Map<string, number>();
  for (const g of actuales) {
    const quien = g.familyMemberId ? (miembros?.get(g.familyMemberId) ?? "Otro miembro") : TITULAR;
    miembro.set(quien, (miembro.get(quien) ?? 0) + g.amount);
  }

  const fuera = categorias.filter((c) => !c.presupuestada && c.nombre !== SIN_CATEGORIA);

  return {
    quincena,
    vigente,
    total,
    n: actuales.length,
    ticket: actuales.length ? round2(total / actuales.length) : 0,
    historial,
    historialCorto: historial < HISTORIAL_MINIMO,
    promedio,
    delta: deltaPct(total, promedio),
    corteDia: vigente ? k + 1 : null,
    promedioCompleto,
    serie,
    ritmo,
    categorias,
    sinCategoria: categorias.find((c) => c.nombre === SIN_CATEGORIA)?.total ?? 0,
    repetidos,
    porDiaSemana: reparto(semana, totalVentana, ordenSemana),
    porTramo: reparto(tramos, totalVentana, TRAMOS),
    deuda: { consumo: round2(total - deuda), deuda },
    porMiembro: reparto(miembro, total),
    fueraDePresupuesto: { total: suma(actuales.filter((g) => fuera.some((c) => c.nombre === g.category))), categorias: fuera.map((c) => c.nombre) }
  };
}

