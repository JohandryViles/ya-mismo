-- La API de Storage necesita poder leer el objeto (bajo RLS) para borrarlo.
-- Solo su propia carpeta; las miniaturas se sirven por la URL pública del bucket.
create policy "photos_select_own_folder" on storage.objects for select to authenticated
using (bucket_id = 'outage-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
