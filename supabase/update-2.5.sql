begin;
create table if not exists public.operations_state (
 id integer primary key check(id=1), settings jsonb not null default '{}'::jsonb
);
insert into public.operations_state(id) values(1) on conflict do nothing;
create table if not exists public.operations_reports (
 day date primary key, report jsonb not null, acknowledged boolean not null default false,
 updated_at timestamptz not null default now()
);
alter table public.operations_state enable row level security;
alter table public.operations_reports enable row level security;
grant select,insert,update on public.operations_state,public.operations_reports to authenticated;
drop policy if exists operations_admin on public.operations_state;
create policy operations_admin on public.operations_state for all to authenticated using(public.is_resort_admin()) with check(public.is_resort_admin());
drop policy if exists operations_admin on public.operations_reports;
create policy operations_admin on public.operations_reports for all to authenticated using(public.is_resort_admin()) with check(public.is_resort_admin());
commit;

begin;
alter table public.resort_items add column if not exists operations_forecast text;
alter table public.resort_items add column if not exists operations_forecast_until timestamptz;
alter table public.notices add column if not exists operations_generated boolean not null default false;
create unique index if not exists operations_one_notice on public.notices(operations_generated) where operations_generated;
create or replace function public.operations_apply(p_day date,p_report jsonb,p_actions jsonb,p_notice text) returns integer
language plpgsql security definer set search_path='' as $$
declare a jsonb; n integer:=0; c integer;
begin
 perform pg_advisory_xact_lock(250025);
 perform 1 from public.operations_state where id=1 for update;
 if not exists(select 1 from public.operations_state where id=1 and settings->>'mode'='auto') then return 0; end if;
 for a in select * from jsonb_array_elements(p_actions) loop
  if a->>'to' not in ('open','closed','preparing') then raise exception 'Invalid status'; end if;
  if exists(select 1 from public.operations_state where id=1 and coalesce((settings->'locks'->>(a->>'id'))::boolean,false)) then raise exception 'Manual lock changed'; end if;
  if a->>'table'='ski_connections' then
   update public.ski_connections set status=a->>'to' where id::text=a->>'id' and status=a->>'from';
  else
   update public.resort_items set status=a->>'to', operations_forecast=case when type='lift' and a->>'to'='preparing' then case when a ? 'forecastMinute' then 'Voraussichtlich wieder geöffnet ab '||lpad(((a->>'forecastMinute')::integer/60)::text,2,'0')||':'||lpad(((a->>'forecastMinute')::integer%60)::text,2,'0')||' Uhr (unter Vorbehalt)' else 'Vorübergehende Unterbrechung – erneute Wetterprüfung folgt' end else null end, operations_forecast_until=case when type='lift' and a->>'to'='preparing' then now()+interval '75 minutes' else null end where id::text=a->>'id' and status=a->>'from';
  end if;
  get diagnostics c=row_count;
  if c<>1 then raise exception 'Concurrent status change'; end if;
  n:=n+c;
  p_report:=jsonb_set(p_report,'{history}',coalesce(p_report->'history','[]'::jsonb)||jsonb_build_array(jsonb_build_object('name',a->>'name','decision','Automatisch: '||(a->>'to'),'at',now())));
 end loop;
 for a in select * from jsonb_array_elements(coalesce(p_report->'plan'->'nightActions','[]'::jsonb)) loop
  if not exists(select 1 from public.operations_state where id=1 and coalesce((settings->'locks'->>(a->>'id'))::boolean,false)) then
   update public.resort_items set night_enabled=(a->>'enabled')::boolean,night_start=(a->>'start')::time,night_end=(a->>'end')::time where id::text=a->>'id' and night_enabled=(a->>'from')::boolean;
  end if;
 end loop;
 if nullif(p_notice,'') is null then
  update public.notices set active=false where operations_generated;
 else
  insert into public.notices(title,body,level,active,ticker_icon,operations_generated) values('Betriebshinweis',p_notice,'danger',true,'warning',true)
  on conflict (operations_generated) where operations_generated do update set body=excluded.body,active=true;
 end if;
 insert into public.operations_reports(day,report,acknowledged) values(p_day,p_report,coalesce((p_report->>'ack')::boolean,false)) on conflict(day) do update set report=excluded.report,updated_at=now();
 return n;
end; $$;
revoke all on function public.operations_apply(date,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.operations_apply(date,jsonb,jsonb,text) to service_role;
commit;
