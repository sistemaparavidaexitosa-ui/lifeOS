-- =============================================================================
-- 0081 · LA IA DEL CENTRO ACTÚA (DeepSeek, acceso directo con barandillas)
-- =============================================================================
--
-- Spec: docs/superpowers/specs/2026-11-30-centro-ia-deepseek-design.md
--
--  1. El hilo único del Centro vive en `ai_chat_messages` (gana `kind`,
--     `secciones` y `leido_at`).
--  2. `agente_acciones`: cada escritura de la IA, con la fila de ANTES, para
--     poder deshacerla siempre.
--  3. `agente_confianza`: B → A, por tipo de acción (`tabla:operacion`).
--  4. `centro_tarjetas`: tarjetas que la IA fija en el Centro, en vivo.
--  5. `sugerencias_app`: el modo desarrollador (solo una cuenta, en la app).
--  6. `notification_prefs.coach_push`: el aviso diario del coach, APAGADO.
--  7. Tres funciones `security invoker` (la RLS de quien llama manda):
--     `agente_consultar` (SELECT libre de solo lectura), `agente_esquema` y
--     `agente_hijos` (las FK en cascada, para deshacer un borrado entero).
--
-- RECORDATORIO (memoria de permisos): los grants de aquí NO son los de la base;
-- `alter default privileges` de 0010 abre todo objeto nuevo a anon. La garantía
-- es la RLS (activa en las tablas nuevas) y la prueba pgTAP 0050.
-- =============================================================================

-- 1) EL HILO ------------------------------------------------------------------
alter table public.ai_chat_messages
  add column if not exists kind text not null default 'chat',
  add column if not exists secciones jsonb not null default '[]'::jsonb,
  add column if not exists leido_at timestamptz;

alter table public.ai_chat_messages drop constraint if exists ai_chat_messages_kind_check;
alter table public.ai_chat_messages
  add constraint ai_chat_messages_kind_check check (kind in ('chat', 'coach', 'desarrollador'));

comment on column public.ai_chat_messages.kind is
  'chat = turno del Centro; coach = mensaje proactivo; desarrollador = nota de mejora de la app (solo DESARROLLADOR_EMAIL). 0081.';

-- 2) EL HISTORIAL DE ACCIONES -------------------------------------------------
create table if not exists public.agente_acciones (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  -- El mensaje del hilo que la produjo. Sin FK: la acción se escribe ANTES
  -- que el mensaje final del turno.
  mensaje_id  uuid,
  tabla       text not null,
  operacion   text not null check (operacion in ('crear', 'editar', 'borrar')),
  fila_id     text,
  -- La fila entera antes (editar/borrar) y después (crear/editar).
  antes       jsonb,
  despues     jsonb,
  -- Borrar: las filas hijas que se llevó la cascada, en orden padre → hijo:
  -- [{tabla, filas: [...]}]. Deshacer las reinserta en ese orden.
  cascada     jsonb not null default '[]'::jsonb,
  -- Lo que va a hacer si queda pendiente: {campos} para crear/editar.
  propuesta   jsonb,
  estado      text not null check (estado in ('hecha', 'pendiente', 'deshecha', 'rechazada', 'caducada', 'fallida')),
  tipo        text not null,
  origen      text not null default 'turno' check (origen in ('turno', 'coach', 'boton')),
  resumen     text not null default '',
  motivo      text,
  created_at  timestamptz not null default now(),
  resuelta_at timestamptz
);

create index if not exists idx_agente_acciones_user
  on public.agente_acciones (user_id, created_at desc);

alter table public.agente_acciones enable row level security;
drop policy if exists agente_acciones_own on public.agente_acciones;
create policy agente_acciones_own on public.agente_acciones
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 3) LA CONFIANZA ---------------------------------------------------------------
create table if not exists public.agente_confianza (
  user_id               uuid not null references auth.users(id) on delete cascade,
  tipo                  text not null,
  aprobaciones_seguidas integer not null default 0 check (aprobaciones_seguidas >= 0),
  directo               boolean not null default false,
  updated_at            timestamptz not null default now(),
  primary key (user_id, tipo)
);

alter table public.agente_confianza enable row level security;
drop policy if exists agente_confianza_own on public.agente_confianza;
create policy agente_confianza_own on public.agente_confianza
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 4) LAS TARJETAS FIJADAS -------------------------------------------------------
create table if not exists public.centro_tarjetas (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  titulo     text not null check (char_length(titulo) between 1 and 80),
  seccion    text not null check (seccion in ('metricas', 'lista', 'table', 'chart', 'progreso')),
  -- Un SELECT de solo lectura; se revalida con las reglas de
  -- `agente_consultar` cada vez que se hidrata.
  consulta   text not null check (char_length(consulta) <= 4000),
  parametros jsonb not null default '{}'::jsonb,
  posicion   integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_centro_tarjetas_user on public.centro_tarjetas (user_id, posicion);

alter table public.centro_tarjetas enable row level security;
drop policy if exists centro_tarjetas_own on public.centro_tarjetas;
create policy centro_tarjetas_own on public.centro_tarjetas
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 5) LAS SUGERENCIAS DE MEJORA DE LA APP ----------------------------------------
create table if not exists public.sugerencias_app (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  titulo     text not null check (char_length(titulo) between 1 and 160),
  detalle    text not null default '',
  evidencia  jsonb not null default '{}'::jsonb,
  estado     text not null default 'nueva' check (estado in ('nueva', 'aceptada', 'descartada', 'hecha')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_sugerencias_app_user on public.sugerencias_app (user_id, created_at desc);

alter table public.sugerencias_app enable row level security;
drop policy if exists sugerencias_app_own on public.sugerencias_app;
create policy sugerencias_app_own on public.sugerencias_app
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 6) EL AVISO DEL COACH, APAGADO POR DEFECTO ------------------------------------
alter table public.notification_prefs
  add column if not exists coach_push boolean not null default false;

-- GRANTS de las tablas nuevas (ver el recordatorio de la cabecera).
grant select, insert, update, delete on public.agente_acciones, public.agente_confianza,
  public.centro_tarjetas, public.sugerencias_app to authenticated;
grant all privileges on public.agente_acciones, public.agente_confianza,
  public.centro_tarjetas, public.sugerencias_app to service_role;

-- 7) LAS FUNCIONES ---------------------------------------------------------------

-- SELECT libre de solo lectura, como quien llama.
--  - `security invoker`: la RLS es la de la persona.
--  - `stable`: plpgsql corre las sentencias de una función no volátil en modo
--    de solo lectura; un INSERT/UPDATE/DELETE escondido falla.
--  - El servidor ya filtró la consulta (src/lib/domain/centro/ia/sql.ts); esto
--    es la segunda capa, no la única.
create or replace function public.agente_consultar(consulta text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
set statement_timeout = '4s'
as $$
declare
  limpia text := btrim(consulta);
  resultado jsonb;
begin
  limpia := regexp_replace(limpia, ';\s*$', '');
  if limpia ~ ';' then
    raise exception 'Una sola sentencia.';
  end if;
  if limpia !~* '^\s*(select|with)\s' then
    raise exception 'Solo SELECT.';
  end if;
  if limpia ~* '\m(insert|update|delete|merge|alter|drop|create|grant|revoke|truncate|copy|call|do|vacuum|lock|refresh|pg_sleep|dblink|lo_import|lo_export|set_config)\M' then
    raise exception 'Palabra no permitida en una consulta de lectura.';
  end if;
  -- Una función volátil llamada desde el SELECT sí podría escribir.
  if limpia ~* '\m(nextval|setval|accept_invitation|crear_posicion|enqueue_notification|ritual_gate|graph_[a-z_]+|agente_[a-z_]+|pg_notify|pg_advisory_[a-z_]+)\s*\(' then
    raise exception 'Función no permitida en una consulta de lectura.';
  end if;
  if limpia ~* '\m(auth|storage|vault|extensions|cron|net|realtime|supabase_functions|graphql|pgsodium)\s*\.' then
    raise exception 'Solo el esquema public.';
  end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(q)), ''[]''::jsonb) from (select * from (%s) sub limit 200) q', limpia)
    into resultado;
  return resultado;
end;
$$;

comment on function public.agente_consultar(text) is
  'SELECT de solo lectura de la IA del Centro, con la RLS de quien llama. Máx. 200 filas, 4 s. 0081.';

-- Columnas, tipos, checks y FK de las tablas pedidas. Para que el modelo no
-- adivine nombres de columnas ni valores de enum. Sin tablas (null o vacío):
-- el mapa corto de TODO el esquema public, solo nombres de columnas.
create or replace function public.agente_esquema(tablas text[] default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select case
    when tablas is null or cardinality(tablas) = 0 then (
      select coalesce(jsonb_agg(jsonb_build_object(
        'tabla', c.relname,
        'columnas', (
          select jsonb_agg(a.attname order by a.attnum)
          from pg_attribute a
          where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
        )
      ) order by c.relname), '[]'::jsonb)
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
    )
    else (
      select coalesce(jsonb_agg(jsonb_build_object(
        'tabla', c.relname,
        'columnas', (
          select jsonb_agg(jsonb_build_object(
            'nombre', a.attname,
            'tipo', format_type(a.atttypid, a.atttypmod),
            'obligatoria', a.attnotnull and not a.atthasdef,
            'defecto', a.atthasdef
          ) order by a.attnum)
          from pg_attribute a
          where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
        ),
        'checks', (
          select coalesce(jsonb_agg(pg_get_constraintdef(k.oid)), '[]'::jsonb)
          from pg_constraint k where k.conrelid = c.oid and k.contype = 'c'
        ),
        'referencias', (
          select coalesce(jsonb_agg(pg_get_constraintdef(k.oid)), '[]'::jsonb)
          from pg_constraint k where k.conrelid = c.oid and k.contype = 'f'
        )
      ) order by c.relname), '[]'::jsonb)
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and c.relname = any(tablas)
    )
  end;
$$;

-- Las tablas que dependen de `tabla` con ON DELETE CASCADE: borrar una fila
-- se las lleva, y deshacer tiene que devolverlas.
create or replace function public.agente_hijos(tabla text)
returns table (hija text, columna text, columna_padre text)
language sql
stable
security invoker
set search_path = public
as $$
  select ch.relname::text, ca.attname::text, pa.attname::text
  from pg_constraint k
  join pg_class ch on ch.oid = k.conrelid
  join pg_class pa_t on pa_t.oid = k.confrelid
  join pg_namespace n on n.oid = ch.relnamespace and n.nspname = 'public'
  join pg_attribute ca on ca.attrelid = k.conrelid and ca.attnum = k.conkey[1]
  join pg_attribute pa on pa.attrelid = k.confrelid and pa.attnum = k.confkey[1]
  where k.contype = 'f' and k.confdeltype = 'c' and pa_t.relname = tabla
    and array_length(k.conkey, 1) = 1;
$$;

revoke execute on function public.agente_consultar(text) from public, anon;
revoke execute on function public.agente_esquema(text[]) from public, anon;
revoke execute on function public.agente_hijos(text) from public, anon;
grant execute on function public.agente_consultar(text) to authenticated;
grant execute on function public.agente_esquema(text[]) to authenticated;
grant execute on function public.agente_hijos(text) to authenticated;
