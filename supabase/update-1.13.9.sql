begin;
create table if not exists public.infrastructure (id uuid primary key default gen_random_uuid(), kind text not null check(kind in ('bus','parking','ticket','school','sled','stadium','rental')), x numeric not null check(x between 0 and 1440), y numeric not null check(y between 0 and 810), name text not null check(length(trim(name))>0));
alter table public.infrastructure enable row level security;
grant select on public.infrastructure to anon, authenticated;
grant insert, update, delete on public.infrastructure to authenticated;
drop policy if exists infra_read on public.infrastructure;
create policy infra_read on public.infrastructure for select to anon, authenticated using (true);
drop policy if exists infra_admin on public.infrastructure;
create policy infra_admin on public.infrastructure for all to authenticated using (public.is_resort_admin()) with check (public.is_resort_admin());
do $$ begin alter publication supabase_realtime add table public.infrastructure; exception when duplicate_object then null; end $$;
create table if not exists public.infrastructure_seed (id integer primary key);
alter table public.infrastructure_seed enable row level security;
revoke all on public.infrastructure_seed from anon, authenticated;
insert into public.infrastructure(kind,x,y,name) select v.* from (values
('bus',795.63,372.0,'Skibushaltestelle 1'),
('bus',919.66,447.0,'Skibushaltestelle 2'),
('bus',458.82,569.0,'Skibushaltestelle 3'),
('bus',401.34,620.0,'Skibushaltestelle 4'),
('bus',785.55,551.0,'Skibushaltestelle 5'),
('bus',1142.52,541.0,'Skibushaltestelle 6'),
('bus',1184.87,571.0,'Skibushaltestelle 7'),
('bus',1230.25,536.0,'Skibushaltestelle 8'),
('bus',1307.9,513.0,'Skibushaltestelle 9'),
('bus',1242.35,357.0,'Skibushaltestelle 10'),
('parking',784.54,367.0,'Parkplatz 1'),
('parking',902.52,431.0,'Parkplatz 2'),
('parking',401.34,560.0,'Parkplatz 3'),
('parking',763.36,554.0,'Parkplatz 4'),
('parking',1192.94,561.0,'Parkplatz 5'),
('parking',1253.45,524.0,'Parkplatz 6'),
('ticket',773.45,363.0,'Kassa 1'),
('ticket',450.76,567.0,'Kassa 2'),
('ticket',775.46,548.0,'Kassa 3'),
('ticket',1233.28,523.0,'Kassa 4'),
('school',400.34,595.0,'Skischule 1'),
('school',1255.46,499.0,'Skischule 2'),
('school',1167.73,557.0,'Skischule 3'),
('sled',1253.45,357.0,'Rodelverleih 1'),
('sled',1156.64,546.0,'Rodelverleih 2'),
('stadium',1187.9,540.0,'Weltcup-Stadion'),
('rental',420.5,613.0,'Skiverleih / Intersport 1'),
('rental',1213.11,524.0,'Skiverleih / Intersport 2'),
('rental',1325.04,519.0,'Skiverleih / Intersport 3')) as v(kind,x,y,name) where not exists(select 1 from public.infrastructure_seed where id=1);
insert into public.infrastructure_seed values(1) on conflict do nothing;
commit;
