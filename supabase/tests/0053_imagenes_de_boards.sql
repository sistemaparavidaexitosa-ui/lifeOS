-- 0053_imagenes_de_boards.sql — pgTAP: migración 0084 (D-216).
--
-- El bucket `board-images` es privado y hereda el acceso del board: quien
-- edita el proyecto sube y borra; quien solo lo ve, solo lee; quien no es
-- del espacio, nada. La ruta debe empezar con el id de un board.

begin;
select plan(7);

insert into auth.users (id, instance_id, aud, role, email) values
  ('c0a11111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'img-ana@test.local'),
  ('c0a22222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'img-carla@test.local'),
  ('c0a33333-3333-4333-8333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'img-extrana@test.local')
on conflict (id) do nothing;

insert into public.workspaces (id, owner_id, name, is_personal)
values ('c0a99999-9999-4999-8999-999999999999', 'c0a11111-1111-4111-8111-111111111111', 'Taller', false);
insert into public.memberships (workspace_id, user_id, user_name, role, status) values
  ('c0a99999-9999-4999-8999-999999999999', 'c0a11111-1111-4111-8111-111111111111', 'Ana',   'Owner',  'Active'),
  ('c0a99999-9999-4999-8999-999999999999', 'c0a22222-2222-4222-8222-222222222222', 'Carla', 'Viewer', 'Active');
insert into public.projects (id, owner_id, workspace_id, title, status)
values ('c0aa0000-0000-4000-8000-000000000001', 'c0a11111-1111-4111-8111-111111111111', 'c0a99999-9999-4999-8999-999999999999', 'Taller', 'Active');
insert into public.project_boards (id, project_id, title, created_by)
values ('c0cc0000-0000-4000-8000-000000000001', 'c0aa0000-0000-4000-8000-000000000001', 'Planos', 'c0a11111-1111-4111-8111-111111111111');

select is((select public from storage.buckets where id = 'board-images'), false, 'el bucket es privado');

select set_config('request.jwt.claims', json_build_object('sub', 'c0a11111-1111-4111-8111-111111111111', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok(
  $$insert into storage.objects (bucket_id, name, owner) values ('board-images', 'c0cc0000-0000-4000-8000-000000000001/foto.jpg', 'c0a11111-1111-4111-8111-111111111111')$$,
  'quien edita sube a la carpeta de su board'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner) values ('board-images', 'c0cc0000-0000-4000-8000-00000000ffff/foto.jpg', 'c0a11111-1111-4111-8111-111111111111')$$,
  '42501', null, 'no se sube a la carpeta de un board que no existe'
);

reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c0a22222-2222-4222-8222-222222222222', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*)::int from storage.objects where bucket_id = 'board-images' and name like 'c0cc0000-0000-4000-8000-000000000001/%'), 1, 'quien solo ve el proyecto ve la imagen');
select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner) values ('board-images', 'c0cc0000-0000-4000-8000-000000000001/otra.jpg', 'c0a22222-2222-4222-8222-222222222222')$$,
  '42501', null, 'quien solo ve no sube'
);

reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c0a33333-3333-4333-8333-333333333333', 'role', 'authenticated')::text, true);
set local role authenticated;
select is((select count(*)::int from storage.objects where bucket_id = 'board-images'), 0, 'quien no es del espacio no ve nada');

reset role;
-- Borrar va por la API de Storage (un DELETE directo lo rechaza el propio
-- Supabase): aquí se comprueba que la política exige poder editar.
select ok(
  (select qual from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'board_images_delete') like '%can_edit_project%',
  'borrar exige poder editar el proyecto'
);

select * from finish();
rollback;
