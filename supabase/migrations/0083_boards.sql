-- 0083 · Boards de proyecto (D-215)
--
-- Un Board es una página de trabajo al estilo de Notion que cuelga de un
-- proyecto y nace desde una de sus tareas (hereda su nombre). Su contenido es
-- una lista de BLOQUES (texto, encabezados, listas, casillas, tablas,
-- gráficas…) guardada como un solo jsonb: se lee y se escribe entera, igual
-- que una nota. La forma de cada bloque la valida la app
-- (src/lib/domain/execution/board-bloques.ts); aquí solo se exige que sea un
-- arreglo y que no crezca sin límite.
--
-- Acceso: el mismo que las tareas del proyecto —has_project_access para leer,
-- can_edit_project para escribir—, sin funciones RLS nuevas.
--
-- Una tarea tiene a lo sumo UN board (índice único parcial). Si la tarea se
-- borra, el board se queda en el proyecto con task_id = null: lo escrito no se
-- pierde por limpiar la lista.

create table if not exists public.project_boards (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  task_id     uuid references public.tasks(id) on delete set null,
  title       text not null check (char_length(title) between 1 and 200),
  blocks      jsonb not null default '[]'::jsonb check (
                jsonb_typeof(blocks) = 'array' and pg_column_size(blocks) <= 1048576
              ),
  -- Sube con cada guardado: el cliente manda la que leyó y un guardado viejo
  -- no pisa uno nuevo (dos pestañas, dos personas).
  version     integer not null default 1,
  created_by  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index if not exists project_boards_task_unico
  on public.project_boards (task_id) where task_id is not null;
create index if not exists idx_project_boards_project
  on public.project_boards (project_id, updated_at desc);

alter table public.project_boards enable row level security;

drop policy if exists project_boards_select on public.project_boards;
create policy project_boards_select on public.project_boards
  for select using (public.has_project_access(project_id));

drop policy if exists project_boards_insert on public.project_boards;
create policy project_boards_insert on public.project_boards
  for insert with check (
    public.can_edit_project(project_id)
    and created_by = auth.uid()
    -- La tarea, si la hay, tiene que ser DE ESTE proyecto.
    and (task_id is null or exists (
      select 1 from public.tasks t where t.id = task_id and t.project_id = project_boards.project_id
    ))
  );

drop policy if exists project_boards_update on public.project_boards;
create policy project_boards_update on public.project_boards
  for update using (public.can_edit_project(project_id))
  with check (
    public.can_edit_project(project_id)
    and (task_id is null or exists (
      select 1 from public.tasks t where t.id = task_id and t.project_id = project_boards.project_id
    ))
  );

drop policy if exists project_boards_delete on public.project_boards;
create policy project_boards_delete on public.project_boards
  for delete using (public.can_edit_project(project_id));

-- Un board no se muda de proyecto ni cambia de autor.
create or replace function public.trg_project_boards_fijos()
returns trigger
language plpgsql
security invoker
set search_path = public
as $fn$
begin
  if new.project_id <> old.project_id then
    raise exception 'Un board no cambia de proyecto.';
  end if;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$fn$;

drop trigger if exists project_boards_fijos on public.project_boards;
create trigger project_boards_fijos
  before update on public.project_boards
  for each row execute function public.trg_project_boards_fijos();

-- Los privilegios por defecto de Supabase dan TODO: se deja lo que se usa.
revoke all on public.project_boards from anon;
revoke truncate, references, trigger on public.project_boards from authenticated;
grant select, insert, update, delete on public.project_boards to authenticated;
grant all privileges on public.project_boards to service_role;

comment on table public.project_boards is
  'D-215: páginas de trabajo (bloques) de un proyecto, nacidas desde una tarea. blocks = arreglo validado por la app.';
