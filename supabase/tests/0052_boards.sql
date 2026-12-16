-- 0052_boards.sql — pgTAP: migración 0083 (D-215), los boards de proyecto.
--
-- Lo que se prueba: que el acceso es el de las tareas del proyecto (quien
-- edita escribe, quien solo ve lee, quien no es del espacio no ve nada), que
-- una tarea tiene un solo board, que la tarea tiene que ser del mismo
-- proyecto, que un board no se muda de proyecto y que borrar la tarea no
-- borra el board.

begin;
select plan(13);

insert into auth.users (id, instance_id, aud, role, email) values
  ('b0a11111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'board-ana@test.local'),
  ('b0a22222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'board-carla@test.local'),
  ('b0a33333-3333-4333-8333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'board-extrana@test.local')
on conflict (id) do nothing;

insert into public.workspaces (id, owner_id, name, is_personal)
values ('b0a99999-9999-4999-8999-999999999999', 'b0a11111-1111-4111-8111-111111111111', 'Estudio', false);
insert into public.memberships (workspace_id, user_id, user_name, role, status) values
  ('b0a99999-9999-4999-8999-999999999999', 'b0a11111-1111-4111-8111-111111111111', 'Ana',   'Owner',  'Active'),
  ('b0a99999-9999-4999-8999-999999999999', 'b0a22222-2222-4222-8222-222222222222', 'Carla', 'Viewer', 'Active');
insert into public.projects (id, owner_id, workspace_id, title, status) values
  ('b0aa0000-0000-4000-8000-000000000001', 'b0a11111-1111-4111-8111-111111111111', 'b0a99999-9999-4999-8999-999999999999', 'Remodelación', 'Active'),
  ('b0aa0000-0000-4000-8000-000000000002', 'b0a11111-1111-4111-8111-111111111111', 'b0a99999-9999-4999-8999-999999999999', 'Otro', 'Active');
insert into public.tasks (id, project_id, title, status) values
  ('b0bb0000-0000-4000-8000-000000000001', 'b0aa0000-0000-4000-8000-000000000001', 'Elegir proveedor', 'Pending'),
  ('b0bb0000-0000-4000-8000-000000000002', 'b0aa0000-0000-4000-8000-000000000002', 'De otro proyecto', 'Pending');

select ok(not has_table_privilege('anon', 'public.project_boards', 'select'), 'anon no puede leer project_boards');

-- Ana (Owner) crea el board de su tarea.
select set_config('request.jwt.claims', json_build_object('sub', 'b0a11111-1111-4111-8111-111111111111', 'role', 'authenticated')::text, true);
set local role authenticated;

select lives_ok(
  $$insert into public.project_boards (id, project_id, task_id, title, blocks, created_by) values
    ('b0cc0000-0000-4000-8000-000000000001', 'b0aa0000-0000-4000-8000-000000000001', 'b0bb0000-0000-4000-8000-000000000001', 'Elegir proveedor', '[{"id":"1","tipo":"texto","texto":"hola"}]', 'b0a11111-1111-4111-8111-111111111111')$$,
  'quien edita el proyecto crea el board de una tarea'
);
select throws_ok(
  $$insert into public.project_boards (project_id, task_id, title, created_by) values
    ('b0aa0000-0000-4000-8000-000000000001', 'b0bb0000-0000-4000-8000-000000000001', 'Otro', 'b0a11111-1111-4111-8111-111111111111')$$,
  '23505', null, 'una tarea tiene un solo board'
);
select throws_ok(
  $$insert into public.project_boards (project_id, task_id, title, created_by) values
    ('b0aa0000-0000-4000-8000-000000000001', 'b0bb0000-0000-4000-8000-000000000002', 'Cruzado', 'b0a11111-1111-4111-8111-111111111111')$$,
  '42501', null, 'la tarea tiene que ser del mismo proyecto'
);
select throws_ok(
  $$insert into public.project_boards (project_id, title, blocks, created_by) values
    ('b0aa0000-0000-4000-8000-000000000001', 'Raro', '{"no":"arreglo"}', 'b0a11111-1111-4111-8111-111111111111')$$,
  '23514', null, 'los bloques son un arreglo'
);

update public.project_boards set title = 'Proveedores', version = version + 1 where id = 'b0cc0000-0000-4000-8000-000000000001';
select is((select version from public.project_boards where id = 'b0cc0000-0000-4000-8000-000000000001'), 2, 'quien edita guarda y sube la versión');

select throws_ok(
  $$update public.project_boards set project_id = 'b0aa0000-0000-4000-8000-000000000002' where id = 'b0cc0000-0000-4000-8000-000000000001'$$,
  'P0001', 'Un board no cambia de proyecto.', 'un board no se muda de proyecto'
);

-- Carla (Viewer) lee pero no escribe.
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'b0a22222-2222-4222-8222-222222222222', 'role', 'authenticated')::text, true);
set local role authenticated;

select is((select count(*)::int from public.project_boards where id = 'b0cc0000-0000-4000-8000-000000000001'), 1, 'quien solo ve el proyecto lee el board');
update public.project_boards set title = 'Hackeado' where id = 'b0cc0000-0000-4000-8000-000000000001';
select is((select title from public.project_boards where id = 'b0cc0000-0000-4000-8000-000000000001'), 'Proveedores', 'quien solo ve no edita');
select throws_ok(
  $$insert into public.project_boards (project_id, title, created_by) values
    ('b0aa0000-0000-4000-8000-000000000001', 'De Carla', 'b0a22222-2222-4222-8222-222222222222')$$,
  '42501', null, 'quien solo ve no crea boards'
);

-- La extraña no ve nada.
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'b0a33333-3333-4333-8333-333333333333', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*)::int from public.project_boards where project_id = 'b0aa0000-0000-4000-8000-000000000001'), 0, 'quien no es del espacio no ve el board');
delete from public.project_boards where id = 'b0cc0000-0000-4000-8000-000000000001';

-- Borrar la tarea deja el board, sin tarea.
reset role;
select is((select count(*)::int from public.project_boards where id = 'b0cc0000-0000-4000-8000-000000000001'), 1, 'quien no es del espacio no borra');
delete from public.tasks where id = 'b0bb0000-0000-4000-8000-000000000001';
select ok(
  (select task_id is null from public.project_boards where id = 'b0cc0000-0000-4000-8000-000000000001'),
  'borrar la tarea no borra el board'
);

select * from finish();
rollback;
