begin;
create table if not exists public.resort_status_clock (id integer primary key check(id=1), changed_at timestamptz not null default now());
insert into public.resort_status_clock(id) values(1) on conflict do nothing;
alter table public.resort_status_clock enable row level security;
grant select on public.resort_status_clock to anon,authenticated;
drop policy if exists clock_read on public.resort_status_clock;
create policy clock_read on public.resort_status_clock for select to anon,authenticated using(true);
create or replace function public.touch_resort_status_clock() returns trigger language plpgsql security definer set search_path = '' as $$
begin
 update public.resort_status_clock set changed_at=greatest(changed_at,clock_timestamp()) where id=1;
 return new;
end; $$;
revoke execute on function public.touch_resort_status_clock() from public,anon,authenticated;
drop trigger if exists resort_item_clock on public.resort_items;
create trigger resort_item_clock after update on public.resort_items for each row when (old.status is distinct from new.status or old.night_enabled is distinct from new.night_enabled or (new.night_enabled and (old.night_start is distinct from new.night_start or old.night_end is distinct from new.night_end))) execute function public.touch_resort_status_clock();
drop trigger if exists ski_connection_clock on public.ski_connections;
create trigger ski_connection_clock after update on public.ski_connections for each row when (old.status is distinct from new.status) execute function public.touch_resort_status_clock();
do $$ begin alter publication supabase_realtime add table public.resort_status_clock; exception when duplicate_object then null; end $$;
commit;
