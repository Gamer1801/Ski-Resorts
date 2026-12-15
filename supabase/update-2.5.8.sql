begin;
alter table public.resort_items
 add column if not exists technical_fault boolean not null default false,
 add column if not exists technical_status text not null default 'closed',
 add column if not exists technical_estimate text not null default 'unknown',
 add column if not exists technical_until time,
 add column if not exists technical_day date,
 add column if not exists technical_public boolean not null default true;
create table if not exists public.technical_fault_details (
 item_id uuid primary key references public.resort_items(id) on delete cascade,
 reason text not null, started_at timestamptz not null default now()
);
alter table public.technical_fault_details enable row level security;
revoke all on public.technical_fault_details from anon, authenticated;
grant select on public.technical_fault_details to authenticated, service_role;
drop policy if exists fault_admin_read on public.technical_fault_details;
create policy fault_admin_read on public.technical_fault_details for select to authenticated using (public.is_resort_admin());
create or replace function public.set_technical_fault(p_id uuid,p_active boolean,p_reason text,p_status text,p_estimate text,p_until time,p_public boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_resort_admin() then raise exception 'Keine Berechtigung'; end if;
 if p_active then
  if p_status not in ('preparing','closed') or p_estimate not in ('unknown','today','time','long') or coalesce(length(trim(p_reason)),0) not between 1 and 2000 or (p_estimate='time' and p_until is null) then raise exception 'Ungültige Störungsdaten'; end if;
  update public.resort_items set technical_fault=true,technical_status=p_status,technical_estimate=p_estimate,technical_until=case when p_estimate='time' then p_until end,technical_day=(now() at time zone 'Europe/Vienna')::date,technical_public=p_public,status=p_status,night_enabled=false where id=p_id;
  insert into public.technical_fault_details(item_id,reason) values(p_id,p_reason) on conflict(item_id) do update set reason=excluded.reason;
 else
  update public.resort_items set technical_fault=false,technical_estimate='unknown',technical_until=null where id=p_id;
  delete from public.technical_fault_details where item_id=p_id;
 end if;
end; $$;
revoke all on function public.set_technical_fault(uuid,boolean,text,text,text,time,boolean) from public,anon;
grant execute on function public.set_technical_fault(uuid,boolean,text,text,text,time,boolean) to authenticated;
create or replace function public.guard_technical_fault() returns trigger language plpgsql set search_path='' as $$
begin
 if new.technical_fault then new.status:=new.technical_status; new.night_enabled:=false; end if;
 return new;
end; $$;
drop trigger if exists guard_technical_fault on public.resort_items;
create trigger guard_technical_fault before update on public.resort_items for each row execute function public.guard_technical_fault();
create table if not exists public.technical_fault_history (
 id bigint generated always as identity primary key,
 item_id uuid not null, reason text not null,
 started_at timestamptz not null, ended_at timestamptz not null
);
alter table public.technical_fault_history enable row level security;
revoke all on public.technical_fault_history from anon, authenticated;
grant select on public.technical_fault_history to authenticated, service_role;
drop policy if exists fault_history_admin on public.technical_fault_history;
create policy fault_history_admin on public.technical_fault_history for select to authenticated using (public.is_resort_admin());
create or replace function public.archive_technical_fault() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.technical_fault_history(item_id,reason,started_at,ended_at) values(old.item_id,old.reason,old.started_at,now());
 return old;
end; $$;
drop trigger if exists archive_technical_fault on public.technical_fault_details;
create trigger archive_technical_fault before delete on public.technical_fault_details for each row execute function public.archive_technical_fault();
-- Wetterprognosen: Teil derselben Transaktion.
alter table public.resort_items add column if not exists weather_forecast text, add column if not exists weather_forecast_until timestamptz, add column if not exists weather_forecast_status text;

create or replace function public.operations_apply(p_day date,p_report jsonb,p_actions jsonb,p_notice text) returns integer
language plpgsql security definer set search_path='' as $$
declare a jsonb; n integer:=0; c integer;
begin
 perform pg_advisory_xact_lock(250025);
 perform 1 from public.operations_state where id=1 for update;
 if not exists(select 1 from public.operations_state where id=1 and settings->>'mode'='auto' and settings->'serverVerified'='true'::jsonb) then return 0; end if;
 for a in select * from jsonb_array_elements(p_actions) loop
  if a->>'to' not in ('open','closed','preparing') then raise exception 'Invalid status'; end if;
  if coalesce(a->>'table','resort_items') <> 'ski_connections' and exists(select 1 from public.operations_state where id=1 and coalesce((settings->'locks'->>(a->>'id'))::boolean,false)) then raise exception 'Manual lock changed'; end if;
  if a->>'table'='ski_connections' then
   update public.ski_connections set status=a->>'to' where id::text=a->>'id' and status=a->>'from';
  else
   update public.resort_items set status=a->>'to', operations_forecast=case when type='lift' and a->>'to'='preparing' then case when a ? 'forecastMinute' then 'Voraussichtlich wieder geöffnet ab '||lpad(((a->>'forecastMinute')::integer/60)::text,2,'0')||':'||lpad(((a->>'forecastMinute')::integer%60)::text,2,'0')||' Uhr (unter Vorbehalt)' else 'Vorübergehende Unterbrechung – erneute Wetterprüfung folgt' end else null end, operations_forecast_until=case when type='lift' and a->>'to'='preparing' then now()+interval '75 minutes' else null end where id::text=a->>'id' and status=a->>'from' and not technical_fault;
  end if;
  get diagnostics c=row_count;
  if c<>1 then raise exception 'Concurrent status change'; end if;
  n:=n+c;
  p_report:=jsonb_set(p_report,'{history}',coalesce(p_report->'history','[]'::jsonb)||jsonb_build_array(jsonb_build_object('name',a->>'name','decision','Automatisch: '||(a->>'to'),'at',now(),'from',a->>'from','to',a->>'to','reason',a->>'reason','detail',a->>'detail')));
  p_report:=jsonb_set(p_report,'{recs}',coalesce((select jsonb_agg(case when r->>'id'=a->>'id' and coalesce(r->>'table','resort_items')=coalesce(a->>'table','resort_items') and r->>'to'=a->>'to' then r||jsonb_build_object('decision','Automatisch übernommen') else r end order by ord) from jsonb_array_elements(p_report->'recs') with ordinality as e(r,ord)),'[]'::jsonb));
 end loop;
 for a in select * from jsonb_array_elements(coalesce(p_report->'plan'->'nightActions','[]'::jsonb)) loop
  if not exists(select 1 from public.operations_state where id=1 and coalesce((settings->'locks'->>(a->>'id'))::boolean,false)) then
   update public.resort_items set night_enabled=(a->>'enabled')::boolean,night_start=(a->>'start')::time,night_end=(a->>'end')::time where id::text=a->>'id' and not technical_fault and night_enabled=(a->>'from')::boolean;
  end if;
 end loop;
 -- Refresh forecasts even when no status changes occurred.
 if p_report ? 'weatherWindows' then
 update public.resort_items x set weather_forecast=f.label, weather_forecast_until=case when f.label is not null then now()+make_interval(mins=>f.minutes) end, weather_forecast_status=case when f.label is not null then x.status end
 from (select i.id, case when not i.technical_fault and not coalesce((st.settings->'locks'->>i.id::text)::boolean,false) then a->>'label' end as label, least(30,greatest(1,(a->>'validMinutes')::integer)) as minutes from public.resort_items i cross join public.operations_state st left join lateral (select v as a from jsonb_array_elements(p_report->'weatherWindows') v where v->>'id'=i.id::text limit 1) z on true where st.id=1 and i.type='lift') f
 where x.id=f.id and (f.label is not null or x.weather_forecast is not null);
 end if;
 if nullif(p_notice,'') is null then
  update public.notices set active=false where operations_generated;
 else
  insert into public.notices(title,body,level,active,ticker_icon,operations_generated) values('Betriebshinweis',p_notice,'danger',true,'warning',true)
  on conflict (operations_generated) where operations_generated do update set body=excluded.body,active=true where public.notices.body is distinct from excluded.body or not public.notices.active;
 end if;
 insert into public.operations_reports(day,report,acknowledged) values(p_day,p_report,coalesce((p_report->>'ack')::boolean,false)) on conflict(day) do update set report=excluded.report,acknowledged=excluded.acknowledged,updated_at=now();
 return n;
end; $$;
revoke all on function public.operations_apply(date,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.operations_apply(date,jsonb,jsonb,text) to service_role;
commit;
