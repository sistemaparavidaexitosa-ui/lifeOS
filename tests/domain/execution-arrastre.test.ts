import { test } from "node:test";
import assert from "node:assert/strict";
import { destinoAlSoltar, limitarNivel, rangoDeNivel } from "../../src/lib/domain/execution/arrastre.ts";
import type { BoardTaskLike } from "../../src/lib/domain/board.ts";

let pos = 0;
function t(id: string, parent: string | null = null): BoardTaskLike {
  return { id, title: id, status: "Pending", priority: "Medium", urgent: false, due: null, startDate: null, parentTaskId: parent, groupId: "g", position: pos++ };
}

// A
//   A1
//   A2
//     A2a
// B
// C
pos = 0;
const TAREAS = [t("A"), t("A1", "A"), t("A2", "A"), t("A2a", "A2"), t("B"), t("C")];

test("rangoDeNivel: de hija de la de arriba a la altura de la de abajo", () => {
  assert.deepEqual(rangoDeNivel({ id: "A1", nivel: 1 }, { id: "A2", nivel: 1 }), { min: 1, max: 2 });
  assert.deepEqual(rangoDeNivel({ id: "A2a", nivel: 2 }, { id: "B", nivel: 0 }), { min: 0, max: 3 });
  assert.deepEqual(rangoDeNivel(null, { id: "A", nivel: 0 }), { min: 0, max: 0 });
  assert.deepEqual(rangoDeNivel({ id: "x", nivel: 3 }, null), { min: 0, max: 3 });
  assert.equal(limitarNivel(7, { min: 1, max: 2 }), 2);
  assert.equal(limitarNivel(-2, { min: 1, max: 2 }), 1);
});

test("destinoAlSoltar: arrastrar a la derecha la vuelve primera hija de la de arriba", () => {
  const d = destinoAlSoltar(TAREAS, "C", { id: "B", nivel: 0 }, 1);
  assert.deepEqual(d, { parentTaskId: "B", groupId: "g", orden: ["C"] });
});

test("destinoAlSoltar: subir de nivel la deja tras la rama de su antepasado", () => {
  // A2a sale de A2 y de A: queda principal, justo después de A.
  const d = destinoAlSoltar(TAREAS, "A2a", { id: "A2", nivel: 1 }, 0);
  assert.deepEqual(d, { parentTaskId: null, groupId: "g", orden: ["A", "A2a", "B", "C"] });
});

test("destinoAlSoltar: bajar una principal dentro de otra rama", () => {
  const d = destinoAlSoltar(TAREAS, "C", { id: "A2a", nivel: 2 }, 2);
  assert.deepEqual(d, { parentTaskId: "A2", groupId: "g", orden: ["A2a", "C"] });
});

test("destinoAlSoltar: sin fila arriba, la primera de las principales", () => {
  const d = destinoAlSoltar(TAREAS, "C", null, 0);
  assert.deepEqual(d?.orden, ["C", "A", "B"]);
});

test("destinoAlSoltar: soltar donde ya estaba no hace nada", () => {
  assert.equal(destinoAlSoltar(TAREAS, "B", { id: "A2a", nivel: 2 }, 0), null);
  assert.equal(destinoAlSoltar(TAREAS, "A2", { id: "A1", nivel: 1 }, 1), null);
});

test("destinoAlSoltar: nunca dentro de su propia rama", () => {
  assert.equal(destinoAlSoltar(TAREAS, "A", { id: "A2a", nivel: 2 }, 3), null);
});
