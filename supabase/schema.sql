-- Bergwelt Skigebietsplattform
-- Im Supabase SQL Editor vollständig ausführen.

create extension if not exists pgcrypto;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.resort_items (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('lift','piste','hut','offer')),
  name text not null,
  status text not null default 'closed' check (status in ('open','preparing','closed')),
  operating_hours text,
  description text,
  map_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  level text not null default '' check (level in ('','warning','danger')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.visitor_info (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create or replace function public.is_resort_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_users
    where user_id = auth.uid()
  );
$$;

alter table public.admin_users enable row level security;
alter table public.resort_items enable row level security;
alter table public.notices enable row level security;
alter table public.visitor_info enable row level security;

-- Die Admin-Liste ist für eingeloggte Nutzer nicht lesbar; die Admin-Prüfung
-- erfolgt über die SECURITY DEFINER-Funktion.
drop policy if exists "admin list private" on public.admin_users;
create policy "admin list private" on public.admin_users
for select to authenticated using (user_id = auth.uid());

drop policy if exists "public read resort items" on public.resort_items;
create policy "public read resort items" on public.resort_items
for select to anon, authenticated using (true);

drop policy if exists "admin manage resort items" on public.resort_items;
create policy "admin manage resort items" on public.resort_items
for all to authenticated using (public.is_resort_admin()) with check (public.is_resort_admin());

drop policy if exists "public read notices" on public.notices;
create policy "public read notices" on public.notices
for select to anon, authenticated using (active = true or public.is_resort_admin());

drop policy if exists "admin manage notices" on public.notices;
create policy "admin manage notices" on public.notices
for all to authenticated using (public.is_resort_admin()) with check (public.is_resort_admin());

drop policy if exists "public read visitor info" on public.visitor_info;
create policy "public read visitor info" on public.visitor_info
for select to anon, authenticated using (active = true or public.is_resort_admin());

drop policy if exists "admin manage visitor info" on public.visitor_info;
create policy "admin manage visitor info" on public.visitor_info
for all to authenticated using (public.is_resort_admin()) with check (public.is_resort_admin());

-- Realtime für Statusänderungen aktivieren (falls noch nicht enthalten).
do $$
begin
  alter publication supabase_realtime add table public.resort_items;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.notices;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.visitor_info;
exception when duplicate_object then null;
when undefined_object then null;
end $$;

-- Optional: Beispielinhalte zum Testen
insert into public.resort_items (type,name,status,operating_hours,description,map_key) values
('lift','Bergbahn Sonnenblick','open','09:00–16:00 Uhr','Hauptzubringer ins Skigebiet.','lift-1'),
('lift','Gipfel-Express','preparing','09:15–15:45 Uhr','Verbindung zum Gipfel.','lift-2'),
('piste','Panorama-Abfahrt','open','Durchgehend während des Liftbetriebs','Breite blaue Familienabfahrt.','piste-1'),
('piste','Waldschneise','closed','Durchgehend während des Liftbetriebs','Anspruchsvolle rote Abfahrt.','piste-2'),
('piste','Talabfahrt','preparing','Durchgehend während des Liftbetriebs','Rückkehr zur Talstation.','piste-3'),
('hut','Panorama-Hütte','open','09:00–16:30 Uhr','Sonnenterrasse am Berg.','hut-1'),
('offer','Rodelabend','closed','Freitags nach Ankündigung','Besonderes Abendangebot.','offer-1')
on conflict do nothing;

insert into public.notices (title,body,level,active)
select 'Willkommen in der Bergwelt','Dies sind Beispielhinweise. Du kannst sie in der Admin-Steuerzentrale bearbeiten oder deaktivieren.','',true
where not exists (select 1 from public.notices);

insert into public.visitor_info (title,body,active,sort_order)
select 'Kassenöffnungszeiten','Täglich von 08:30 bis 16:00 Uhr (Beispieldaten).',true,1
where not exists (select 1 from public.visitor_info);
