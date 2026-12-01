import { test } from "node:test";
import assert from "node:assert/strict";
import {
  necesitaPermiso,
  revisarEscritura,
  revisarReglas,
  siguienteConfianza,
  UMBRAL_CONFIANZA,
  resumenDeAccion
} from "../../src/lib/domain/centro/ia/barandillas.ts";
import { resolverIaDeepSeek, esDesarrollador } from "../../src/lib/domain/centro/ia/config.ts";

test("crear y editar van directo; borrar y dinero preguntan", () => {
  assert.equal(necesitaPermiso("tasks", "crear", null), false);
  assert.equal(necesitaPermiso("tasks", "editar", null), false);
  assert.equal(necesitaPermiso("tasks", "borrar", null), true);
  assert.equal(necesitaPermiso("accounts", "crear", null), true);
  assert.equal(necesitaPermiso("accounts", "crear", { aprobaciones_seguidas: 5, directo: true }), false);
});

test("la confianza crece hasta el umbral y se cae al deshacer", () => {
  let c = null as ReturnType<typeof siguienteConfianza> | null;
  for (let i = 0; i < UMBRAL_CONFIANZA - 1; i++) c = siguienteConfianza(c, "aprobada");
  assert.equal(c!.directo, false);
  c = siguienteConfianza(c, "aprobada");
  assert.equal(c.directo, true);
  assert.deepEqual(siguienteConfianza(c, "deshecha"), { aprobaciones_seguidas: 0, directo: false });
  assert.equal(siguienteConfianza(c, "rechazada").directo, false);
});

test("revisarEscritura: tablas prohibidas, ids y columnas protegidas", () => {
  assert.equal(revisarEscritura({ tabla: "profiles", operacion: "editar", id: "x", campos: { ai_domains: [] } }).ok, false);
  assert.equal(revisarEscritura({ tabla: "agente_confianza", operacion: "crear", campos: { tipo: "x" } }).ok, false);
  assert.equal(revisarEscritura({ tabla: "tasks", operacion: "editar", campos: { title: "a" } }).ok, false);
  const r = revisarEscritura({ tabla: "tasks", operacion: "crear", campos: { title: "a", user_id: "otro", id: "x" } });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.deepEqual(r.campos, { title: "a" });
    assert.deepEqual(r.ignorados.sort(), ["id", "user_id"]);
  }
  assert.equal(revisarEscritura({ tabla: "tasks", operacion: "crear", campos: { user_id: "x" } }).ok, false);
  assert.equal(revisarEscritura({ tabla: "tasks; drop", operacion: "crear", campos: { a: 1 } }).ok, false);
});

test("reglas: transiciones de tareas", () => {
  assert.equal(revisarReglas("tasks", "editar", { status: "Completed" }, { antes: { status: "Pending" } }).ok, false);
  assert.equal(revisarReglas("tasks", "editar", { status: "InProgress" }, { antes: { status: "Pending" } }).ok, true);
  assert.equal(revisarReglas("tasks", "crear", { status: "Completed" }, { antes: null }).ok, false);
});

test("reglas: un retiro no deja la inversión en negativo (D-200)", () => {
  const movimientos = [{ id: "a", kind: "aportacion" as const, amount: 100, occurred_on: "2026-01-01", created_at: "2026-01-01T00:00:00Z" }];
  assert.equal(revisarReglas("investment_movements", "crear", { kind: "retiro", amount: 50, occurred_on: "2026-02-01" }, { antes: null, movimientos }).ok, true);
  assert.equal(revisarReglas("investment_movements", "crear", { kind: "retiro", amount: 500, occurred_on: "2026-02-01" }, { antes: null, movimientos }).ok, false);
});

test("resumen de una acción", () => {
  assert.equal(resumenDeAccion("tasks", "crear", { title: "Pan" }, false), "Creé «Pan» en tasks.");
  assert.equal(resumenDeAccion("tasks", "borrar", { title: "Pan" }, true), "¿Borro «Pan» en tasks?");
});

test("config: sin llave no se enciende; desarrollador por email", () => {
  assert.equal(resolverIaDeepSeek({ CENTRO_IA_DEEPSEEK: "1" }).activa, false);
  const c = resolverIaDeepSeek({ CENTRO_IA_DEEPSEEK: "1", DEEPSEEK_API_KEY: "k", DESARROLLADOR_EMAIL: " Luis@X.com " });
  assert.equal(c.activa, true);
  assert.equal(c.modelo, "deepseek-flash");
  assert.equal(esDesarrollador(c, "luis@x.com"), true);
  assert.equal(esDesarrollador(c, "otro@x.com"), false);
  assert.equal(esDesarrollador(resolverIaDeepSeek({}), "luis@x.com"), false);
});
