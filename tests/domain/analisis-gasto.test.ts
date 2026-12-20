// D-224: análisis del comportamiento de gasto, sin IA.
import { test } from "node:test";
import assert from "node:assert/strict";
import { analizarGasto, gastosDelLedger, SIN_CATEGORIA, TITULAR, type Gasto } from "../../src/lib/domain/money/analisis-gasto.ts";
import { quincenaFor } from "../../src/lib/domain/quincena.ts";

let n = 0;
const g = (date: string, amount: number, category = "Comida", memo = "algo", extra: Partial<Gasto> = {}): Gasto => ({
  id: String(++n),
  date,
  category,
  memo,
  amount,
  debtId: null,
  familyMemberId: null,
  ...extra
});

const Q = quincenaFor("2026-12-10"); // Quincena 1 · 1–15 dic

test("gastosDelLedger: fuera reversados, reversiones e ingresos; categoría vacía = Sin categoría", () => {
  const gs = gastosDelLedger([
    { id: "a", type: "expense", date: "2026-12-02", category: "", status: "Posted", lines: [{ account: "x", amount: -100 }], memo: "café" },
    { id: "b", type: "expense", date: "2026-12-02", category: "Comida", status: "Reversed", lines: [{ account: "x", amount: -50 }] },
    { id: "c", type: "expense", date: "2026-12-03", category: "Comida", status: "Posted", lines: [{ account: "x", amount: 50 }] },
    { id: "d", type: "income", date: "2026-12-03", category: null, status: "Posted", lines: [{ account: "x", amount: 900 }] }
  ]);
  assert.deepEqual(
    gs.map((x) => [x.id, x.amount, x.category]),
    [["a", 100, SIN_CATEGORIA]]
  );
});

test("Sin historial: total, ticket y nada que comparar", () => {
  const a = analizarGasto({ gastos: [g("2026-12-02", 100), g("2026-12-05", 300)], quincena: Q, hoy: "2026-12-10", presupuestadas: [] });
  assert.equal(a.total, 400);
  assert.equal(a.n, 2);
  assert.equal(a.ticket, 200);
  assert.equal(a.historial, 0);
  assert.equal(a.historialCorto, true);
  assert.equal(a.promedio, null);
  assert.equal(a.ritmo?.deltaProyeccion, null);
});

test("El historial empieza en la quincena del primer gasto (no cuenta ceros de antes)", () => {
  const gastos = [g("2026-11-20", 200), g("2026-12-03", 300)];
  const a = analizarGasto({ gastos, quincena: Q, hoy: "2026-12-19", presupuestadas: [] });
  assert.equal(a.historial, 1);
  assert.equal(a.promedio, 200);
  assert.equal(a.delta, 50);
  assert.deepEqual(
    a.serie.map((s) => [s.key, s.total, s.vista]),
    [
      ["2026-11-Q2", 200, false],
      ["2026-12-Q1", 300, true]
    ]
  );
});

test("Quincena vigente: se mide hasta hoy y se compara AL MISMO DÍA, no contra quincenas completas", () => {
  const gastos = [
    // Previas: al día 5 llevaban 100 y 300 → esperado 200.
    g("2026-11-16", 100),
    g("2026-11-28", 500),
    g("2026-11-03", 300),
    g("2026-11-12", 100),
    // Vista: 300 al día 5; lo del 12 todavía «no existe» si hoy es el 5.
    g("2026-12-01", 300),
    g("2026-12-12", 999)
  ];
  const a = analizarGasto({ gastos, quincena: Q, hoy: "2026-12-05", presupuestadas: [] });
  assert.equal(a.total, 300);
  assert.equal(a.historial, 2);
  assert.equal(a.corteDia, 5);
  assert.equal(a.promedio, 200);
  assert.equal(a.delta, 50);
  assert.equal(a.promedioCompleto, 500);
  assert.ok(a.ritmo);
  assert.equal(a.ritmo!.dia, 5);
  assert.equal(a.ritmo!.dias, 15);
  assert.equal(a.ritmo!.proyeccion, 900);
  assert.equal(a.ritmo!.deltaProyeccion, 80);
  // La categoría también se compara al día 5.
  assert.equal(a.categorias[0]!.promedio, 200);
});

test("Quincena pasada: sin ritmo, cuenta toda la quincena", () => {
  const a = analizarGasto({ gastos: [g("2026-12-01", 100), g("2026-12-15", 50)], quincena: Q, hoy: "2026-12-19", presupuestadas: [] });
  assert.equal(a.vigente, false);
  assert.equal(a.total, 150);
  assert.equal(a.ritmo, null);
});

test("Categorías: orden, %, promedio previo, y si están en el presupuesto (sin acentos ni mayúsculas)", () => {
  const gastos = [g("2026-11-20", 100, "Súper"), g("2026-12-02", 300, "Súper"), g("2026-12-03", 100, "Café"), g("2026-12-04", 100, "")];
  const a = analizarGasto({ gastos: gastosDelLedgerShim(gastos), quincena: Q, hoy: "2026-12-19", presupuestadas: ["super"] });
  assert.deepEqual(
    a.categorias.map((c) => [c.nombre, c.total, c.pct, c.promedio, c.delta, c.presupuestada]),
    [
      ["Súper", 300, 60, 100, 200, true],
      ["Café", 100, 20, 0, null, false],
      [SIN_CATEGORIA, 100, 20, 0, null, false]
    ]
  );
  assert.equal(a.sinCategoria, 100);
  assert.deepEqual(a.fueraDePresupuesto, { total: 100, categorias: ["Café"] });
});

// Una categoría vacía llega del ledger como SIN_CATEGORIA.
function gastosDelLedgerShim(gs: Gasto[]): Gasto[] {
  return gs.map((x) => ({ ...x, category: x.category || SIN_CATEGORIA }));
}

test("Lo que se repite: mismo concepto (sin acentos ni mayúsculas) 3+ veces en la ventana", () => {
  const gastos = [
    g("2026-11-17", 60, "Café", "Café Starbucks"),
    g("2026-11-25", 70, "Café", "cafe starbucks"),
    g("2026-12-02", 80, "Café", "Café  Starbucks!"),
    g("2026-12-03", 500, "Súper", "Walmart"),
    g("2026-12-04", 500, "Súper", "Walmart")
  ];
  const a = analizarGasto({ gastos, quincena: Q, hoy: "2026-12-10", presupuestadas: [] });
  assert.equal(a.repetidos.length, 1);
  const r = a.repetidos[0]!;
  assert.equal(r.concepto, "Café  Starbucks!");
  assert.equal(r.n, 3);
  assert.equal(r.total, 210);
  assert.equal(r.ticket, 70);
  assert.equal(r.porQuincena, 105); // 210 en 2 quincenas
});

test("Calendario: día de la semana y tramo de la quincena (el 16 es día 1 del tramo)", () => {
  // 2026-12-07 es lunes; 2026-11-16 también.
  const gastos = [g("2026-12-07", 300), g("2026-11-16", 100), g("2026-11-27", 100)];
  const a = analizarGasto({ gastos, quincena: Q, hoy: "2026-12-10", presupuestadas: [] });
  assert.equal(a.porDiaSemana[0]!.etiqueta, "Lunes");
  assert.equal(a.porDiaSemana[0]!.total, 400);
  assert.equal(a.porDiaSemana[0]!.pct, 80);
  assert.deepEqual(
    a.porTramo.map((t) => [t.etiqueta, t.total]),
    [
      ["Días 1–5", 100],
      ["Días 6–10", 300],
      ["Días 11 al cierre", 100]
    ]
  );
});

test("Deuda vs consumo y por miembro", () => {
  const gastos = [
    g("2026-12-02", 1000, "Deudas", "Pago tarjeta"),
    g("2026-12-03", 200, "Comida", "x", { debtId: "d1" }),
    g("2026-12-04", 300, "Comida", "y", { familyMemberId: "m1" }),
    g("2026-12-05", 500)
  ];
  const a = analizarGasto({ gastos, quincena: Q, hoy: "2026-12-10", presupuestadas: [], miembros: new Map([["m1", "Ana"]]) });
  assert.deepEqual(a.deuda, { consumo: 800, deuda: 1200 });
  assert.deepEqual(
    a.porMiembro.map((m) => [m.etiqueta, m.total]),
    [
      [TITULAR, 1700],
      ["Ana", 300]
    ]
  );
});
