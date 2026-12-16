-- 0084 · Imágenes de los boards (D-216)
--
-- Las fotos que se suben a un board (bloque «Imagen» o dentro de una
-- «Pizarra») viven en un bucket PRIVADO, `board-images`, con la ruta
-- `{board_id}/{archivo}`. El acceso sale del board —y el board hereda el del
-- proyecto (0083)—: quien ve el proyecto ve la imagen (con una URL firmada),
-- quien lo edita sube y borra. Mismo patrón que `task-files` (0020): sin
-- funciones SECURITY DEFINER nuevas.
--
-- El navegador vuelve a codificar cada foto (JPEG/WebP, ≤ 2000 px) antes de
-- subirla: 10 MB por archivo es holgado, y nada que no sea imagen entra.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('board-images', 'board-images', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists board_images_select on storage.objects;
create policy board_images_select on storage.objects for select
  using (
    bucket_id = 'board-images'
    and exists (
      select 1 from public.project_boards b
      where b.id::text = (storage.foldername(name))[1]
        and public.has_project_access(b.project_id)
    )
  );

drop policy if exists board_images_insert on storage.objects;
create policy board_images_insert on storage.objects for insert
  with check (
    bucket_id = 'board-images'
    and exists (
      select 1 from public.project_boards b
      where b.id::text = (storage.foldername(name))[1]
        and public.can_edit_project(b.project_id)
    )
  );

drop policy if exists board_images_delete on storage.objects;
create policy board_images_delete on storage.objects for delete
  using (
    bucket_id = 'board-images'
    and exists (
      select 1 from public.project_boards b
      where b.id::text = (storage.foldername(name))[1]
        and public.can_edit_project(b.project_id)
    )
  );
