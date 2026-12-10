-- Más allá de agua y luz: incidentes que la gente necesita saber en poco tiempo.
-- La columna sigue llamándose "service" para no romper clientes existentes.
alter table public.outages drop constraint outages_service_check;
alter table public.outages add constraint outages_service_check check (service in (
  'water', 'power', 'internet',                 -- servicios
  'crash', 'injury', 'road', 'blocked', 'tree', -- vías y tránsito
  'flood', 'landslide', 'quake', 'cables', 'fire' -- riesgos y clima
));

-- Datos demo de incidentes (coordenadas aproximadas en Manta)
insert into public.outages
  (service, status, lat, lng, place_label, city, note, confirm_count, restored_count, is_demo, created_at, restored_at)
values
  ('flood',     'active',   -0.9655, -80.7155, 'Av. de la Cultura', 'Manta', 'Calle inundada, los carros no pasan',          6, 0, true, now() - interval '1 hour 40 minutes', null),
  ('landslide', 'active',   -0.9735, -80.6990, 'Vía a Montecristi', 'Manta', 'Deslave tapa un carril',                       4, 0, true, now() - interval '3 hours', null),
  ('crash',     'active',   -0.9505, -80.7230, 'Malecón',           'Manta', 'Choque entre dos carros, tráfico lento',       3, 0, true, now() - interval '20 minutes', null),
  ('cables',    'active',   -0.9640, -80.7330, 'Los Almendros',     'Manta', 'Cables en el suelo tras la lluvia, no tocar',  5, 0, true, now() - interval '45 minutes', null),
  ('road',      'active',   -0.9790, -80.7260, 'Circunvalación',    'Manta', 'Hundimiento grande en la vía',                 8, 0, true, now() - interval '2 days', null),
  ('tree',      'restored', -0.9560, -80.7180, 'Centro',            'Manta', 'Árbol caído sobre la vereda',                  2, 2, true, now() - interval '6 hours', now() - interval '4 hours');

-- El reinicio demo (pg_cron, cada 15 min) incluye los nuevos incidentes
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
      ('Tarqui',            'active',   7, 0, interval '5 hours 20 minutes', null::interval),
      ('Altamira',          'active',   4, 0, interval '50 minutes',         null),
      ('Jocay',             'active',   3, 0, interval '2 hours 5 minutes',  null),
      ('Los Esteros',       'active',   9, 0, interval '9 hours',            null),
      ('Umiña',             'active',   2, 0, interval '25 minutes',         null),
      ('Urbirríos',         'active',   5, 0, interval '1 day 3 hours',      null),
      ('Santa Martha',      'active',   2, 0, interval '1 hour 15 minutes',  null),
      ('La Pradera',        'active',   1, 0, interval '35 minutes',         null),
      ('Barbasquillo',      'restored', 6, 2, interval '7 hours',            interval '2 hours'),
      ('Miraflores',        'restored', 3, 2, interval '4 hours',            interval '3 hours 10 minutes'),
      ('Av. de la Cultura', 'active',   6, 0, interval '1 hour 40 minutes',  null),
      ('Vía a Montecristi', 'active',   4, 0, interval '3 hours',            null),
      ('Malecón',           'active',   3, 0, interval '20 minutes',         null),
      ('Los Almendros',     'active',   5, 0, interval '45 minutes',         null),
      ('Circunvalación',    'active',   8, 0, interval '2 days',             null),
      ('Centro',            'restored', 2, 2, interval '6 hours',            interval '4 hours')
    ) as d(place, status, confirms, restoreds, age, restored_ago)
   where o.is_demo and o.place_label = d.place;
end;
$$;
revoke all on function public.refresh_demo_outages() from public, anon, authenticated;
