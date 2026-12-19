// D-223: el Centro registra un gasto con SU fecha y SU categoría, sin «Otros» callado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { analizar } from "../../src/lib/domain/centro/interprete/analizar.ts";
import { categoriaDicha, resolverAnalisis, type ContextoDeResolucion } from "../../src/lib/domain/centro/interprete/resolver.ts";
import type { Domain } from "../../src/lib/domain/insights/types.ts";

const H = "2026-12-16";
const BAN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SUP = "11111111-1111-4111-8111-111111111111";
const LUZ = "22222222-2222-4222-8222-222222222222";
const COM = "33333333-3333-4333-8333-333333333333";
const TODOS: Domain[] = ["money"];
const CATS = [
  { id: SUP, nombre: "Súper" },
  { id: LUZ, nombre: "Luz" },
  { id: COM, nombre: "Comida" }
];

function ctx(parcial: Partial<ContextoDeResolucion> = {}): ContextoDeResolucion {
  return { autorizados: TODOS, catalogo: { accounts: [{ id: BAN, nombre: "Banorte" }], categories: CATS }, candidatos: [], alimentos: [], hoy: H, ...parcial };
}

const resolver = (texto: string, c = ctx()) => resolverAnalisis(analizar(texto, H), c);

test("categoriaDicha: palabra entera, sin acentos, plural simple", () => {
  assert.equal(categoriaDicha(CATS, "super walmart")?.id, SUP);
  assert.equal(categoriaDicha(CATS, "comidas de la semana")?.id, COM);
  assert.equal(categoriaDicha(CATS, "superman"), undefined);
  assert.equal(categoriaDicha(CATS, "gasolina"), undefined);
});

test("«ayer gasté 250 en el super»: fecha de ayer, categoría reconocida, y la quincena", () => {
  const r = resolver("ayer gasté 250 en el super");
  assert.equal(r.tipo, "cambios", JSON.stringify(r));
  if (r.tipo !== "cambios") return;
  const campos = (r.cambios[0] as { campos: Record<string, unknown> }).campos;
  assert.equal(campos.entry_date, "2026-12-15");
  assert.equal(campos.category, "Súper");
  assert.equal(campos.amount, 250);
  // El 15 es de la primera quincena aunque se registre el 16.
  assert.match(r.entendi, /cae en Quincena 1 · 1–15 dic/);
});

test("Sin categoría reconocible: pregunta cuál, con las de la persona y la marca de cada una", () => {
  const r = resolver("gasté 400 en gasolina");
  assert.equal(r.tipo, "pregunta", JSON.stringify(r));
  if (r.tipo !== "pregunta") return;
  assert.match(r.entendi, /¿En qué categoría\?/);
  assert.deepEqual(
    r.opciones.map((o) => o.etiqueta),
    ["Súper", "Luz", "Comida"]
  );
  assert.ok(r.opciones[1]!.texto.endsWith(`#${LUZ}`));
});

test("Al elegir una opción se registra con esa categoría", () => {
  const r = resolver(`gasté 400 en gasolina #${LUZ}`);
  assert.equal(r.tipo, "cambios", JSON.stringify(r));
  if (r.tipo !== "cambios") return;
  assert.equal((r.cambios[0] as { campos: Record<string, unknown> }).campos.category, "Luz");
});

test("Sin ninguna categoría guardada no se inventa «Otros»: sigue la IA", () => {
  const r = resolver("gasté 400 en gasolina", ctx({ catalogo: { accounts: [{ id: BAN, nombre: "Banorte" }], categories: [] } }));
  assert.equal(r.tipo, "ia");
});

test("Un ingreso no pide categoría", () => {
  const r = resolver("cobré 15000 de sueldo");
  assert.equal(r.tipo, "cambios", JSON.stringify(r));
});
