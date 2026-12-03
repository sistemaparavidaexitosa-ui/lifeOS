// tests/domain/curva-deuda.test.ts — D-213
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  resumenDeDeuda,
  historiaDeDeuda,
  proyectarDeuda,
  sumarMeses,
  curvaTotal,
  proyeccionTotal,
  type DeudaParaCurva,
  type PagoDeDeuda,
  type AjusteDeDeuda
} from "../../src/lib/domain/money/curva-deuda.ts";

const base: DeudaParaCurva = { saldo: 7000, original: 10000, desde: "2026-01-01", alta: "2026-01-01", tasa: 24 };
const pago = (fecha: string, monto: number): PagoDeDeuda => ({ id: fecha, fecha, monto, nota: "" });
const ajuste = (fecha: string, monto: number, tipo: "cargo" | "ajuste" = "cargo"): AjusteDeDeuda => ({ id: fecha, fecha, monto, tipo, nota: "" });

test("resumen: pagos del ledger explican todo", () => {
  const r = resumenDeDeuda(base, [pago("2026-02-01", 2000), pago("2026-03-01", 1000)], []);
  assert.deepEqual(r, { original: 10000, aportado: 3000, pagadoAntes: 0, cargos: 0, saldo: 7000, avancePct: 30 });
});

test("resumen: deuda vieja sin original — se deriva y cuadra", () => {
  const r = resumenDeDeuda({ ...base, original: null }, [pago("2026-02-01", 500)], [ajuste("2026-02-15", 200)]);
  assert.equal(r.original, 7300);
  assert.equal(r.aportado, 500);
  assert.equal(r.pagadoAntes, 0);
  assert.equal(r.cargos, 200);
});

test("resumen: lo que el registro no explica se pagó antes de la app", () => {
  const r = resumenDeDeuda(base, [pago("2026-02-01", 1000)], []);
  assert.equal(r.pagadoAntes, 2000);
  assert.equal(r.aportado, 3000);
});

test("resumen: si el saldo subió sin registro, es un cargo", () => {
  const r = resumenDeDeuda({ ...base, saldo: 10500 }, [], []);
  assert.equal(r.pagadoAntes, 0);
  assert.equal(r.cargos, 500);
  assert.equal(r.aportado, 0);
});

test("resumen: liquidada = 100 %", () => {
  assert.equal(resumenDeDeuda({ ...base, saldo: 0 }, [pago("2026-02-01", 10000)], []).avancePct, 100);
});

test("historia: arranca en el original, baja con pagos, sube con cargos y termina en el saldo de hoy", () => {
  const h = historiaDeDeuda(
    { ...base, saldo: 7500 },
    [pago("2026-02-01", 2000), pago("2026-03-01", 1000)],
    [ajuste("2026-02-20", 500)],
    "2026-04-10"
  );
  assert.deepEqual(h, [
    { fecha: "2026-01-01", saldo: 10000, aportado: 0 },
    { fecha: "2026-02-01", saldo: 8000, aportado: 2000 },
    { fecha: "2026-02-20", saldo: 8500, aportado: 2000 },
    { fecha: "2026-03-01", saldo: 7500, aportado: 3000 },
    { fecha: "2026-04-10", saldo: 7500, aportado: 3000 }
  ]);
});

test("historia: dos pagos el mismo día son un punto", () => {
  const h = historiaDeDeuda({ ...base, saldo: 9000 }, [pago("2026-02-01", 400), pago("2026-02-01", 600)], [], "2026-02-01");
  assert.deepEqual(h, [
    { fecha: "2026-01-01", saldo: 10000, aportado: 0 },
    { fecha: "2026-02-01", saldo: 9000, aportado: 1000 }
  ]);
});

test("historia: lo pagado antes entra el día del alta", () => {
  const h = historiaDeDeuda({ ...base, desde: "2025-06-01", alta: "2026-01-15" }, [], [], "2026-03-01");
  assert.deepEqual(h, [
    { fecha: "2025-06-01", saldo: 10000, aportado: 0 },
    { fecha: "2026-01-15", saldo: 7000, aportado: 3000 },
    { fecha: "2026-03-01", saldo: 7000, aportado: 3000 }
  ]);
});

test("historia: termina en el saldo de hoy aunque haya pagos fechados antes de `desde`", () => {
  const h = historiaDeDeuda({ ...base, saldo: 9500 }, [pago("2025-12-20", 500)], [], "2026-01-05");
  assert.equal(h[0]!.fecha, "2025-12-20");
  assert.equal(h[h.length - 1]!.saldo, 9500);
});

test("sumarMeses recorta al fin de mes", () => {
  assert.equal(sumarMeses("2026-01-31", 1), "2026-02-28");
  assert.equal(sumarMeses("2026-11-15", 3), "2027-02-15");
  assert.equal(sumarMeses("2028-01-31", 1), "2028-02-29");
});

test("proyección: sin interés, saldo / pago meses", () => {
  const p = proyectarDeuda(1000, 0, 250, "2026-01-10");
  assert.equal(p.meses, 4);
  assert.equal(p.interes, 0);
  assert.equal(p.fechaFin, "2026-05-10");
  assert.deepEqual(p.puntos.map((x) => x.saldo), [1000, 750, 500, 250, 0]);
});

test("proyección: con interés coincide con simulateSingleDebt (meses)", () => {
  const p = proyectarDeuda(10000, 24, 1000, "2026-01-01");
  assert.equal(p.meses, 12);
  assert.ok(p.interes > 1000 && p.interes < 1400);
});

test("proyección: si el pago no cubre el interés, no se liquida", () => {
  const p = proyectarDeuda(10000, 24, 150, "2026-01-01");
  assert.equal(p.meses, null);
  assert.equal(p.fechaFin, null);
});

test("proyección: liquidada no proyecta", () => {
  assert.deepEqual(proyectarDeuda(0, 24, 100, "2026-01-01").puntos, []);
});

test("curvaTotal suma por fecha; antes de existir una deuda cuenta 0", () => {
  const a = [
    { fecha: "2026-01-01", saldo: 1000, aportado: 0 },
    { fecha: "2026-03-01", saldo: 800, aportado: 200 }
  ];
  const b = [
    { fecha: "2026-02-01", saldo: 500, aportado: 0 },
    { fecha: "2026-03-01", saldo: 400, aportado: 100 }
  ];
  assert.deepEqual(curvaTotal([a, b]), [
    { fecha: "2026-01-01", saldo: 1000, aportado: 0 },
    { fecha: "2026-02-01", saldo: 1500, aportado: 0 },
    { fecha: "2026-03-01", saldo: 1200, aportado: 300 }
  ]);
});

test("proyeccionTotal: la que se liquida antes queda en 0", () => {
  const p = proyeccionTotal([proyectarDeuda(500, 0, 250, "2026-01-01"), proyectarDeuda(1000, 0, 250, "2026-01-01")]);
  assert.deepEqual(p.map((x) => x.saldo), [1500, 1000, 500, 250, 0]);
  assert.equal(p[4]!.fecha, "2026-05-01");
});
