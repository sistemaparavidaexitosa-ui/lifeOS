import { test } from "node:test";
import assert from "node:assert/strict";
import { revisarSql, tablasDeLaConsulta } from "../../src/lib/domain/centro/ia/sql.ts";

test("acepta un SELECT y un WITH, y devuelve las tablas", () => {
  const r = revisarSql("select date_trunc('week', created_at) s, count(*) from habit_logs join habits h on h.id = habit_id group by 1;");
  assert.equal(r.ok, true);
  if (r.ok) assert.deepEqual(r.tablas.sort(), ["habit_logs", "habits"]);
  assert.equal(revisarSql("with x as (select * from tasks) select * from x").ok, true);
});

test("los CTE y las funciones no cuentan como tablas", () => {
  assert.deepEqual(tablasDeLaConsulta("with x as (select 1 from tasks) select * from x, generate_series(1,3)"), ["tasks"]);
});

test("rechaza escrituras, varias sentencias y otros esquemas", () => {
  assert.equal(revisarSql("delete from tasks").ok, false);
  assert.equal(revisarSql("select 1; drop table tasks").ok, false);
  assert.equal(revisarSql("with d as (delete from tasks returning *) select * from d").ok, false);
  assert.equal(revisarSql("select * from auth.users").ok, false);
  assert.equal(revisarSql("select pg_sleep(10)").ok, false);
  assert.equal(revisarSql("").ok, false);
});

test("las palabras dentro de textos o columnas no engañan", () => {
  assert.equal(revisarSql("select updated_at, created_at from tasks where title = 'delete this; now'").ok, true);
});

test("tablas ilegibles y bloqueadas", () => {
  assert.equal(revisarSql("select * from push_subscriptions").ok, false);
  assert.equal(revisarSql("select * from accounts", ["accounts"]).ok, false);
  assert.equal(revisarSql("select * from public.tasks").ok, true);
});

test("funciones con efectos dentro de un SELECT", () => {
  assert.equal(revisarSql("select accept_invitation('x')").ok, false);
  assert.equal(revisarSql("select nextval('s')").ok, false);
  assert.equal(revisarSql("select * from graph_subgraph('x')").ok, false);
  assert.equal(revisarSql("select count(*), sum(amount), date_trunc('day', created_at) from food_entries group by 3").ok, true);
});
