import { test } from "node:test";
import assert from "node:assert/strict";
import { seccionDeMostrar, seccionDeTarjeta } from "../../src/lib/domain/centro/ia/mostrar.ts";
import { validarPorSeccion } from "../../src/lib/domain/centro/runtime/validador.ts";
import { aEsquemaJson } from "../../src/lib/domain/centro/ia/openai.ts";
import { HERRAMIENTAS_BASE, HERRAMIENTAS_DESARROLLADOR } from "../../src/lib/domain/centro/ia/herramientas.ts";

const validas = (s: ReturnType<typeof seccionDeMostrar>) => (s ? validarPorSeccion([s], [], "test") : []);

test("mostrar: cada tipo produce una sección que el validador acepta", () => {
  assert.equal(validas(seccionDeMostrar({ tipo: "metricas", titulo: "Hoy", items: [{ etiqueta: "Gasto", valor: "$820" }] }, "a")).length, 1);
  assert.equal(validas(seccionDeMostrar({ tipo: "lista", titulo: "Tareas", items: [{ id: "t1", titulo: "Pan", estado: "Pending", href: "/execution" }] }, "b")).length, 1);
  assert.equal(validas(seccionDeMostrar({ tipo: "tabla", titulo: "T", columnas: ["a", "b"], filas: [["1", "2"]] }, "c")).length, 1);
  assert.equal(validas(seccionDeMostrar({ tipo: "grafica", titulo: "G", grafica: { tipo: "barras", unidad: "MXN", puntos: [{ x: "L", y: 1 }, { x: "M", y: 2 }] } }, "d")).length, 1);
  assert.equal(validas(seccionDeMostrar({ tipo: "progreso", titulo: "Metas", items: [{ titulo: "Ahorro", pct: 140, valor: "70/50" }] }, "e")).length, 1);
  assert.equal(validas(seccionDeMostrar({ tipo: "ir_a", items: [{ etiqueta: "Dinero", href: "/money" }] }, "f")).length, 1);
});

test("mostrar: sin datos o con enlaces externos no pinta", () => {
  assert.equal(seccionDeMostrar({ tipo: "lista", items: [] }, "x"), null);
  assert.equal(seccionDeMostrar({ tipo: "ir_a", items: [{ etiqueta: "Fuera", href: "https://malo.com" }] }, "x"), null);
  assert.equal(seccionDeMostrar({ tipo: "grafica", grafica: { puntos: [{ x: "a", y: 1 }] } }, "x"), null);
});

test("tarjeta: una fila de métricas, una serie y una de progreso", () => {
  const m = seccionDeTarjeta({ id: "1", titulo: "Semana", seccion: "metricas", parametros: {} }, [{ gasto: 820, presupuesto: 1000 }]);
  assert.equal(validas(m).length, 1);
  const c = seccionDeTarjeta({ id: "2", titulo: "Peso", seccion: "chart", parametros: { x: "dia", y: "kg" } }, [{ dia: "L", kg: 80 }, { dia: "M", kg: 79.5 }]);
  assert.equal(validas(c).length, 1);
  const p = seccionDeTarjeta({ id: "3", titulo: "Metas", seccion: "progreso", parametros: { titulo: "nombre", actual: "va", meta: "meta" } }, [{ id: "g", nombre: "Ahorro", va: 25, meta: 100 }]);
  assert.equal(validas(p).length, 1);
  if (p?.kind === "progreso") assert.equal(p.data.items[0]!.pct, 25);
});

test("herramientas: nombres únicos y esquemas en minúsculas", () => {
  const nombres = [...HERRAMIENTAS_BASE, ...HERRAMIENTAS_DESARROLLADOR].map((h) => h.function.name);
  assert.equal(new Set(nombres).size, nombres.length);
  assert.deepEqual(aEsquemaJson({ type: "OBJECT", properties: { a: { type: "STRING" } }, required: ["a"] }), { type: "object", properties: { a: { type: "string" } }, required: ["a"] });
});
