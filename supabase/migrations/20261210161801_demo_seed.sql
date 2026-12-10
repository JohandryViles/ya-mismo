insert into public.outages
  (service, status, lat, lng, place_label, city, note, confirm_count, restored_count, is_demo, created_at, restored_at)
values
  ('water','active',   -0.9525, -80.7080, 'Tarqui',       'Manta', 'Desde la madrugada sin agua',          7, 0, true, now() - interval '5 hours 20 minutes', null),
  ('power','active',   -0.9590, -80.7290, 'Altamira',     'Manta', 'Se fue la luz en toda la cuadra',      4, 0, true, now() - interval '50 minutes', null),
  ('water','active',   -0.9620, -80.7200, 'Jocay',        'Manta', null,                                   3, 0, true, now() - interval '2 hours 5 minutes', null),
  ('water','active',   -0.9535, -80.6950, 'Los Esteros',  'Manta', 'Dicen que ya mismo llega el tanquero', 9, 0, true, now() - interval '9 hours', null),
  ('power','active',   -0.9545, -80.7400, 'Umiña',        'Manta', null,                                   2, 0, true, now() - interval '25 minutes', null),
  ('water','active',   -0.9770, -80.7130, 'Urbirríos',    'Manta', 'Desde ayer sin agua',                  5, 0, true, now() - interval '1 day 3 hours', null),
  ('power','active',   -0.9700, -80.7050, 'Santa Martha', 'Manta', null,                                   2, 0, true, now() - interval '1 hour 15 minutes', null),
  ('water','active',   -0.9680, -80.7240, 'La Pradera',   'Manta', null,                                   1, 0, true, now() - interval '35 minutes', null),
  ('water','restored', -0.9500, -80.7520, 'Barbasquillo', 'Manta', 'Ya volvió el agua',                    6, 2, true, now() - interval '7 hours', now() - interval '2 hours'),
  ('power','restored', -0.9600, -80.7120, 'Miraflores',   'Manta', null,                                   3, 2, true, now() - interval '4 hours', now() - interval '3 hours 10 minutes');
