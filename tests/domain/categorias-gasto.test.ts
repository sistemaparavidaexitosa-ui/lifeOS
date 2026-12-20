import { test } from "node:test";
import assert from "node:assert/strict";
import { gruposDeCategorias, categoriaElegida, NUEVA_NO_PLANEADA } from "../../src/lib/domain/money/categorias.ts";

test("las categorías con línea de presupuesto van arriba; el resto es no planeado", () => {
  const g = gruposDeCategorias(["Súper", "Gasolina"], ["Gasolina", "Regalos", "Súper", "Médico", "Otros"]);
  assert.deepEqual(g.presupuesto, ["Gasolina", "Súper"]);
  assert.deepEqual(g.noPlaneadas, ["Médico", "Otros", "Regalos"]);
});

test("una línea de presupuesto que aún no está en el catálogo también aparece", () => {
  const g = gruposDeCategorias(["Renta"], []);
  assert.deepEqual(g.presupuesto, ["Renta"]);
  assert.deepEqual(g.noPlaneadas, []);
});

test("no repite una categoría que solo cambia en acentos o mayúsculas", () => {
  const g = gruposDeCategorias(["Súper"], ["super", "Médico", "medico"]);
  assert.deepEqual(g.presupuesto, ["Súper"]);
  assert.deepEqual(g.noPlaneadas, ["Médico"]);
});

test("elegir de la lista guarda esa categoría", () => {
  assert.equal(categoriaElegida("Gasolina", "", ["Gasolina"]), "Gasolina");
});

test("agregar una no planeada guarda lo escrito, limpio", () => {
  assert.equal(categoriaElegida(NUEVA_NO_PLANEADA, "  Reparación   del coche ", ["Gasolina"]), "Reparación del coche");
});

test("agregar una que ya existe con otra forma usa el nombre existente", () => {
  assert.equal(categoriaElegida(NUEVA_NO_PLANEADA, "medico", ["Médico"]), "Médico");
  assert.equal(categoriaElegida(NUEVA_NO_PLANEADA, "súper", ["Super"]), "Super");
});

test("agregar sin escribir nada no da categoría", () => {
  assert.equal(categoriaElegida(NUEVA_NO_PLANEADA, "   ", ["Médico"]), "");
  assert.equal(categoriaElegida("", "", []), "");
});

test("Ingreso y Ahorro no se ofrecen como gasto no planeado", () => {
  const g = gruposDeCategorias(["Súper"], ["Ingreso", "Ahorro", "Regalos"]);
  assert.deepEqual(g.noPlaneadas, ["Regalos"]);
});
