// src/lib/domain/money/curva-deuda.ts
// Lo aportado, lo que falta y la curva de una deuda (D-213). Puro, probado en
// tests/domain/curva-deuda.test.ts.
//
// De dónde sale cada número:
//   · PAGOS: gastos del ledger con `debt_id` que no están reversados.
//   · CARGOS/AJUSTES: `debt_adjustments`, con signo (un cargo sube la deuda).
//   · SALDO: `debts.balance`, la verdad que lee el resto de la app.
//   · ORIGINAL: `debts.original_amount`; si es NULL (deudas anteriores a
//     D-213), saldo + pagos − ajustes, que cuadra por construcción.
// Si el original dice más de lo que explican pagos y ajustes, la diferencia
// se pagó antes de registrar la deuda en la app («pagado antes»): cuenta como
// aportación. Si dice menos, la deuda subió sin registro: es un ajuste.

import { round2 } from "../budget.ts";

export interface PagoDeDeuda {
  id: string;
  fecha: string;
  monto: number;
  nota: string;
}

export interface AjusteDeDeuda {
  id: string;
  fecha: string;
  /** Con signo: > 0 sube la deuda. */
  monto: number;
  tipo: "cargo" | "ajuste";
  nota: string;
}

export interface DeudaParaCurva {
  saldo: number;
  original: number | null;
  /** `started_on`, o la fecha de alta si no hay. */
  desde: string;
  /** Fecha de alta en la app (`created_at`, día). */
  alta: string;
  /** % anual. */
  tasa: number;
}

export interface ResumenDeDeuda {
  original: number;
  /** Pagos del ledger + lo pagado antes de registrarla. */
  aportado: number;
  pagadoAntes: number;
  /** Suma con signo de cargos, ajustes y la subida sin registro. */
  cargos: number;
  saldo: number;
  /** 0–100: aportado / (aportado + saldo). */
  avancePct: number;
}

const suma = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

export function resumenDeDeuda(d: DeudaParaCurva, pagos: PagoDeDeuda[], ajustes: AjusteDeDeuda[]): ResumenDeDeuda {
  const pagado = suma(pagos.map((p) => p.monto));
  const ajustado = suma(ajustes.map((a) => a.monto));
  const original = d.original ?? Math.max(0, d.saldo + pagado - ajustado);
  // original + ajustes − pagos − saldo: lo que el registro no explica.
  const hueco = round2(original + ajustado - pagado - d.saldo);
  const pagadoAntes = Math.max(0, hueco);
  const subidaSinRegistro = Math.max(0, -hueco);
  const aportado = round2(pagado + pagadoAntes);
  const total = aportado + d.saldo;
  return {
    original: round2(original),
    aportado,
    pagadoAntes: round2(pagadoAntes),
    cargos: round2(ajustado + subidaSinRegistro),
    saldo: round2(d.saldo),
    avancePct: total > 0 ? Math.round((aportado / total) * 100) : 0
  };
}

export interface PuntoDeDeuda {
  fecha: string;
  saldo: number;
  aportado: number;
}

/**
 * El saldo en el tiempo, de `desde` a `hoy`: un punto por fecha con
 * movimientos. Lo que el registro no explica entra el día del alta. El último
 * punto es SIEMPRE el saldo de hoy.
 */
export function historiaDeDeuda(d: DeudaParaCurva, pagos: PagoDeDeuda[], ajustes: AjusteDeDeuda[], hoy: string): PuntoDeDeuda[] {
  const r = resumenDeDeuda(d, pagos, ajustes);
  const sinRegistro = round2(r.cargos - suma(ajustes.map((a) => a.monto)));
  const eventos: { fecha: string; delta: number; aporte: number }[] = [
    ...pagos.map((p) => ({ fecha: p.fecha, delta: -p.monto, aporte: p.monto })),
    ...ajustes.map((a) => ({ fecha: a.fecha, delta: a.monto, aporte: 0 }))
  ];
  if (r.pagadoAntes > 0) eventos.push({ fecha: d.alta, delta: -r.pagadoAntes, aporte: r.pagadoAntes });
  if (sinRegistro > 0) eventos.push({ fecha: d.alta, delta: sinRegistro, aporte: 0 });
  eventos.sort((a, b) => a.fecha.localeCompare(b.fecha));

  const inicio = [d.desde, d.alta, ...eventos.map((e) => e.fecha)].sort()[0]!;
  const puntos: PuntoDeDeuda[] = [{ fecha: inicio, saldo: r.original, aportado: 0 }];
  let saldo = r.original;
  let aportado = 0;
  for (const e of eventos) {
    saldo = round2(Math.max(0, saldo + e.delta));
    aportado = round2(aportado + e.aporte);
    const ultimo = puntos[puntos.length - 1]!;
    if (ultimo.fecha === e.fecha) {
      ultimo.saldo = saldo;
      ultimo.aportado = aportado;
    } else {
      puntos.push({ fecha: e.fecha, saldo, aportado });
    }
  }
  const ultimo = puntos[puntos.length - 1]!;
  if (ultimo.fecha < hoy) puntos.push({ fecha: hoy, saldo: r.saldo, aportado: r.aportado });
  else {
    ultimo.saldo = r.saldo;
    ultimo.aportado = r.aportado;
  }
  return puntos;
}

/** `iso` + n meses, con el día recortado al fin de mes (31 ene + 1 = 28/29 feb). */
export function sumarMeses(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const total = m - 1 + n;
  const año = y + Math.floor(total / 12);
  const mes = ((total % 12) + 12) % 12;
  const fin = new Date(Date.UTC(año, mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(año, mes, Math.min(d, fin))).toISOString().slice(0, 10);
}

export interface Proyeccion {
  /** Desde hoy (saldo actual) hasta liquidarla. Vacía si ya está en 0. */
  puntos: { fecha: string; saldo: number }[];
  /** Meses hasta liquidarla; `null` si con ese pago no se liquida nunca. */
  meses: number | null;
  /** Interés que se pagaría hasta liquidarla. */
  interes: number;
  fechaFin: string | null;
}

const MAX_MESES = 600;

/**
 * Mes a mes con interés simple mensual (tasa/12), igual que
 * `simulateSingleDebt`. Si el pago no cubre el interés del primer mes, la
 * deuda nunca baja: se dice, no se dibuja una curva infinita.
 */
export function proyectarDeuda(saldo: number, tasaAnual: number, pagoMensual: number, hoy: string): Proyeccion {
  if (saldo <= 0.01) return { puntos: [], meses: 0, interes: 0, fechaFin: hoy };
  const r = tasaAnual / 100 / 12;
  if (pagoMensual <= 0 || pagoMensual <= saldo * r) {
    return { puntos: [{ fecha: hoy, saldo: round2(saldo) }], meses: null, interes: 0, fechaFin: null };
  }
  const puntos = [{ fecha: hoy, saldo: round2(saldo) }];
  let s = saldo;
  let interes = 0;
  let meses = 0;
  while (s > 0.01 && meses < MAX_MESES) {
    meses++;
    const i = s * r;
    interes += i;
    s = Math.max(0, s + i - pagoMensual);
    puntos.push({ fecha: sumarMeses(hoy, meses), saldo: round2(s) });
  }
  if (s > 0.01) return { puntos, meses: null, interes: round2(interes), fechaFin: null };
  return { puntos, meses, interes: round2(interes), fechaFin: puntos[puntos.length - 1]!.fecha };
}

/** El saldo de una historia en `fecha`: 0 antes de que exista, el último punto ≤ fecha después. */
function saldoAl(h: PuntoDeDeuda[], fecha: string): { saldo: number; aportado: number } {
  let r = { saldo: 0, aportado: 0 };
  for (const p of h) {
    if (p.fecha > fecha) break;
    r = { saldo: p.saldo, aportado: p.aportado };
  }
  return r;
}

/** Todas las deudas sumadas: un punto por cada fecha en que alguna cambió. */
export function curvaTotal(historias: PuntoDeDeuda[][]): PuntoDeDeuda[] {
  const fechas = [...new Set(historias.flatMap((h) => h.map((p) => p.fecha)))].sort();
  return fechas.map((fecha) => {
    let saldo = 0;
    let aportado = 0;
    for (const h of historias) {
      const s = saldoAl(h, fecha);
      saldo += s.saldo;
      aportado += s.aportado;
    }
    return { fecha, saldo: round2(saldo), aportado: round2(aportado) };
  });
}

/** Proyecciones de varias deudas que empiezan el mismo día, sumadas mes a mes. */
export function proyeccionTotal(proyecciones: Proyeccion[]): { fecha: string; saldo: number }[] {
  const largo = Math.max(0, ...proyecciones.map((p) => p.puntos.length));
  const out: { fecha: string; saldo: number }[] = [];
  for (let i = 0; i < largo; i++) {
    let fecha = "";
    let saldo = 0;
    for (const p of proyecciones) {
      const punto = p.puntos[Math.min(i, p.puntos.length - 1)];
      if (!punto) continue;
      if (i < p.puntos.length) fecha = punto.fecha;
      // Una que no se liquida se queda en su último saldo; una liquidada, en 0.
      saldo += i < p.puntos.length ? punto.saldo : p.meses === null ? punto.saldo : 0;
    }
    out.push({ fecha, saldo: round2(saldo) });
  }
  return out;
}

export interface FilaCurvaDeuda {
  fecha: string;
  /** Lo que se debía ese día (historia). */
  saldo?: number;
  /** Lo que se deberá (proyección). */
  proyectado?: number;
  aportado?: number;
}

/** Une la historia y la proyección en filas para `DebtCurve`. Hoy lleva las dos series. */
export function filasDeCurva(
  historia: { fecha: string; saldo: number; aportado: number }[],
  proyeccion: { fecha: string; saldo: number }[]
): FilaCurvaDeuda[] {
  const filas: FilaCurvaDeuda[] = historia.map((p) => ({ fecha: p.fecha, saldo: p.saldo, aportado: p.aportado }));
  const ultima = filas[filas.length - 1];
  proyeccion.forEach((p, i) => {
    if (i === 0 && ultima && ultima.fecha === p.fecha) ultima.proyectado = p.saldo;
    else filas.push({ fecha: p.fecha, proyectado: p.saldo });
  });
  return filas;
}
