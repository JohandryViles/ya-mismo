-- El proyecto otorga ALL por defecto a anon/authenticated en tablas nuevas,
-- lo que anula los GRANT por columna. Se revoca todo y se vuelve a otorgar lo mínimo.
revoke all on public.outages from anon, authenticated;
revoke all on public.outage_votes from anon, authenticated;

grant select on public.outages to anon, authenticated;
grant insert (service, lat, lng, place_label, city, note, photo_path) on public.outages to authenticated;
grant update (status, note, place_label, photo_path) on public.outages to authenticated;
grant delete on public.outages to authenticated;
grant select on public.outage_votes to anon, authenticated;
grant insert (outage_id, kind) on public.outage_votes to authenticated;

-- Limpia la fila de prueba creada al verificar los permisos
delete from public.outages where id = 'b76fa5f1-ca96-4564-8945-4ec7c10aabf7';
