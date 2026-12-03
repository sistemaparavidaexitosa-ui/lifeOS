-- supabase/tests/0050_ia_deepseek.sql — pgTAP: migración 0081 (IA del Centro sobre DeepSeek).
begin;
select plan(11);

insert into auth.users (id, instance_id, aud, role, email) values
  ('f7777777-7777-4777-8777-777777777777', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ia-a@test.local'),
  ('f8888888-8888-4888-8888-888888888888', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ia-b@test.local')
on conflict (id) do nothing;

-- Las funciones no se abren a anon (la prueba es la garantía, no el revoke).
select ok(not has_function_privilege('anon', 'public.agente_consultar(text)', 'execute'), 'anon no ejecuta agente_consultar');
select ok(not has_function_privilege('anon', 'public.agente_hijos(text)', 'execute'), 'anon no ejecuta agente_hijos');

select set_config('request.jwt.claims', json_build_object('sub', 'f7777777-7777-4777-8777-777777777777', 'role', 'authenticated')::text, true);
set local role authenticated;

insert into public.memory_items (user_id, scope, text, origin) values ('f7777777-7777-4777-8777-777777777777', 'preference', 'Secreto de A', 'user');
insert into public.agente_acciones (user_id, tabla, operacion, estado, tipo) values ('f7777777-7777-4777-8777-777777777777', 'tasks', 'crear', 'hecha', 'tasks:crear');
insert into public.centro_tarjetas (user_id, titulo, seccion, consulta) values ('f7777777-7777-4777-8777-777777777777', 'Mis notas', 'metricas', 'select count(*) from notes');

select is(
  (select jsonb_array_length(public.agente_consultar('select text from memory_items')))::int,
  1,
  'agente_consultar lee con la RLS de quien llama'
);

select throws_ok($$ select public.agente_consultar('delete from memory_items') $$, null, 'Solo SELECT.', 'Una escritura directa se rechaza');
select throws_ok(
  $$ select public.agente_consultar('with d as (delete from memory_items returning *) select * from d') $$,
  null, 'Palabra no permitida en una consulta de lectura.', 'Una escritura escondida en un WITH se rechaza'
);
select throws_ok($$ select public.agente_consultar('select * from auth.users') $$, null, 'Solo el esquema public.', 'Otros esquemas no');
select throws_ok($$ select public.agente_consultar('select 1; select 2') $$, null, 'Una sola sentencia.', 'Una sola sentencia');

select ok(jsonb_array_length(public.agente_esquema(null)) > 10, 'agente_esquema sin tablas da el mapa del esquema');
select ok(exists (select 1 from public.agente_hijos('tasks')), 'agente_hijos ve las cascadas de tasks');

-- La otra persona no ve nada de A.
select set_config('request.jwt.claims', json_build_object('sub', 'f8888888-8888-4888-8888-888888888888', 'role', 'authenticated')::text, true);
select is(
  (select jsonb_array_length(public.agente_consultar('select text from memory_items')))::int,
  0,
  'La RLS manda también dentro de agente_consultar'
);
select is(
  (select count(*)::int from public.agente_acciones) + (select count(*)::int from public.centro_tarjetas),
  0,
  'El historial y las tarjetas son privados de su dueño'
);

select * from finish();
rollback;
