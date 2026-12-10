create table public.outages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete set null,
  service text not null check (service in ('water', 'power')),
  status text not null default 'active' check (status in ('active', 'restored')),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  place_label text check (char_length(place_label) <= 80),
  city text check (char_length(city) <= 80),
  note text check (char_length(note) <= 280),
  photo_path text,
  confirm_count integer not null default 1,
  restored_count integer not null default 0,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  restored_at timestamptz
);
create index outages_status_created_idx on public.outages (status, created_at desc);

create table public.outage_votes (
  outage_id uuid not null references public.outages (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('confirm', 'restored')),
  created_at timestamptz not null default now(),
  primary key (outage_id, user_id, kind)
);

-- RLS
alter table public.outages enable row level security;
alter table public.outage_votes enable row level security;

create policy "outages_select_all" on public.outages for select to anon, authenticated using (true);
create policy "outages_insert_own" on public.outages for insert to authenticated with check (user_id = (select auth.uid()));
create policy "outages_update_own" on public.outages for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "outages_delete_own" on public.outages for delete to authenticated using (user_id = (select auth.uid()));

create policy "votes_select_all" on public.outage_votes for select to anon, authenticated using (true);
create policy "votes_insert_own" on public.outage_votes for insert to authenticated with check (user_id = (select auth.uid()));

-- GRANTs explícitos, por columnas: el cliente no puede tocar contadores, user_id ni is_demo
grant select on public.outages to anon, authenticated;
grant insert (service, lat, lng, place_label, city, note, photo_path) on public.outages to authenticated;
grant update (status, note, place_label, photo_path) on public.outages to authenticated;
grant delete on public.outages to authenticated;
grant select on public.outage_votes to anon, authenticated;
grant insert (outage_id, kind) on public.outage_votes to authenticated;

-- Votos: contadores y consenso (2 votos de "ya volvió" cierran el corte)
create or replace function public.apply_vote()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'confirm' then
    update public.outages set confirm_count = confirm_count + 1 where id = new.outage_id;
  else
    update public.outages
       set restored_count = restored_count + 1,
           status = case when restored_count + 1 >= 2 then 'restored' else status end
     where id = new.outage_id;
  end if;
  return new;
end;
$$;
create trigger outage_votes_apply after insert on public.outage_votes
for each row execute function public.apply_vote();

-- Fecha de restauración automática
create or replace function public.set_restored_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'restored' and old.status is distinct from 'restored' then
    new.restored_at := now();
  elsif new.status = 'active' then
    new.restored_at := null;
  end if;
  return new;
end;
$$;
create trigger outages_set_restored_at before update on public.outages
for each row execute function public.set_restored_at();

-- Anti-spam: máximo 5 reportes por usuario cada 10 minutos
create or replace function public.limit_reports()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.outages o
      where o.user_id = auth.uid() and o.created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'Demasiados reportes seguidos. Intenta en unos minutos.';
  end if;
  return new;
end;
$$;
create trigger outages_limit_reports before insert on public.outages
for each row execute function public.limit_reports();

-- Storage para fotos (se usa en la Fase 2)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('outage-photos', 'outage-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "photos_insert_own_folder" on storage.objects for insert to authenticated
with check (bucket_id = 'outage-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Realtime
alter publication supabase_realtime add table public.outages;
