-- 1) Fotos: cada usuario puede borrar las fotos de su propia carpeta
--    (la app borra la foto al eliminar el reporte).
create policy "photos_delete_own_folder" on storage.objects for delete to authenticated
using (bucket_id = 'outage-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 2) restored_at: respeta un valor explícito puesto por el servidor (p. ej. el reinicio demo).
--    Los clientes no tienen GRANT sobre restored_at, así que para ellos sigue siendo now().
create or replace function public.set_restored_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'restored' and old.status is distinct from 'restored' then
    if new.restored_at is not distinct from old.restored_at then
      new.restored_at := now();
    end if;
  elsif new.status = 'active' then
    new.restored_at := null;
  end if;
  return new;
end;
$$;

-- 3) Datos demo siempre frescos: se reinician cada 15 min a sus edades, estados y contadores originales.
create or replace function public.refresh_demo_outages()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.outage_votes v using public.outages o
   where v.outage_id = o.id and o.is_demo;

  update public.outages o
     set status = d.status,
         confirm_count = d.confirms,
         restored_count = d.restoreds,
         created_at = now() - d.age,
         restored_at = case when d.status = 'restored' then now() - d.restored_ago end
    from (values
      ('Tarqui',       'active',   7, 0, interval '5 hours 20 minutes', null::interval),
      ('Altamira',     'active',   4, 0, interval '50 minutes',         null),
      ('Jocay',        'active',   3, 0, interval '2 hours 5 minutes',  null),
      ('Los Esteros',  'active',   9, 0, interval '9 hours',            null),
      ('Umiña',        'active',   2, 0, interval '25 minutes',         null),
      ('Urbirríos',    'active',   5, 0, interval '1 day 3 hours',      null),
      ('Santa Martha', 'active',   2, 0, interval '1 hour 15 minutes',  null),
      ('La Pradera',   'active',   1, 0, interval '35 minutes',         null),
      ('Barbasquillo', 'restored', 6, 2, interval '7 hours',            interval '2 hours'),
      ('Miraflores',   'restored', 3, 2, interval '4 hours',            interval '3 hours 10 minutes')
    ) as d(place, status, confirms, restoreds, age, restored_ago)
   where o.is_demo and o.place_label = d.place;
end;
$$;

-- Solo la base de datos (pg_cron) puede ejecutarla; no queda expuesta como RPC.
revoke all on function public.refresh_demo_outages() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('refresh-demo-outages', '*/15 * * * *', 'select public.refresh_demo_outages()');
select public.refresh_demo_outages();
