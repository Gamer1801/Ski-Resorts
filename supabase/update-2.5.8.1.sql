begin;
alter table public.resort_items add column if not exists technical_notice jsonb;
create or replace function public.set_technical_fault(p_id uuid,p_active boolean,p_reason text,p_status text,p_estimate text,p_until time,p_public boolean,p_day date)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_resort_admin() then raise exception 'Keine Berechtigung'; end if;
 if p_active then
  if p_status is null or p_estimate is null or p_public is null or p_status not in ('preparing','closed') or p_estimate not in ('unknown','today','time','long') or coalesce(length(trim(p_reason)),0) not between 1 and 2000 or (p_estimate='time' and (p_until is null or p_day is null or p_day < (now() at time zone 'Europe/Vienna')::date)) then raise exception 'Ungültige Störungsdaten'; end if;
  update public.resort_items set technical_fault=true,technical_status=p_status,technical_estimate=p_estimate,technical_until=case when p_estimate='time' then p_until end,technical_day=case when p_estimate='time' then p_day else (now() at time zone 'Europe/Vienna')::date end,technical_public=p_public,status=p_status,night_enabled=false where id=p_id;
  insert into public.technical_fault_details(item_id,reason) values(p_id,p_reason) on conflict(item_id) do update set reason=excluded.reason;
 else
  update public.resort_items set technical_fault=false,technical_estimate='unknown',technical_until=null,technical_notice=null where id=p_id;
  delete from public.technical_fault_details where item_id=p_id;
 end if;
end; $$;
revoke all on function public.set_technical_fault(uuid,boolean,text,text,text,time,boolean,date) from public,anon;
grant execute on function public.set_technical_fault(uuid,boolean,text,text,text,time,boolean,date) to authenticated;
alter table public.resort_items add column if not exists operation_notice jsonb;
alter table public.resort_items add column if not exists notice_previous_status text;
create table if not exists public.operation_notice_details (
 item_id uuid primary key references public.resort_items(id) on delete cascade,
 reason text not null default ''
);
alter table public.operation_notice_details enable row level security;
revoke all on public.operation_notice_details from anon, authenticated;
grant select on public.operation_notice_details to authenticated, service_role;
drop policy if exists notice_admin_read on public.operation_notice_details;
create policy notice_admin_read on public.operation_notice_details for select to authenticated using (public.is_resort_admin());
create or replace function public.set_operation_notice(p_id uuid,p_notice jsonb,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare st text; old_notice jsonb; is_technical boolean;
begin
 if not public.is_resort_admin() then raise exception 'Keine Berechtigung'; end if;
 select operation_notice into old_notice from public.resort_items where id=p_id for update;
 if not found then raise exception 'Anlage nicht gefunden'; end if;
 st:=coalesce(p_notice->>'status','auto');
 is_technical:=coalesce(p_notice->>'kind'='Technische Störung',false);
 if st not in ('auto','open','closed','preparing') or length(coalesce(p_reason,''))>2000 or (p_notice is not null and (jsonb_typeof(p_notice)<>'object' or coalesce(p_notice->>'color','') !~ '^#[0-9a-fA-F]{6}$' or length(coalesce(p_notice->>'message',''))>2000)) then raise exception 'Ungültige Meldung'; end if;
 if p_notice->>'hours'='custom' and (nullif(p_notice->>'day','')::date is null or nullif(p_notice->>'start','')::time is null or nullif(p_notice->>'end','')::time is null or (p_notice->>'start')::time >= (p_notice->>'end')::time) then raise exception 'Ungültige Betriebszeiten'; end if;
 if is_technical then
  raise exception 'Technische Störungen bitte über set_item_notice_channel verwalten';
 end if;
 if p_notice is not null then insert into public.operation_notice_details(item_id,reason) values(p_id,coalesce(p_reason,'')) on conflict(item_id) do update set reason=excluded.reason; end if;
 update public.resort_items set notice_previous_status=case when p_notice is null then case when type in ('offer','hut') and notice_previous_status='open' and not technical_fault then notice_previous_status else null end when (st<>'auto' or coalesce((p_notice->>'lock')::boolean,false) or p_notice->>'hours'='custom') and (old_notice is null or (coalesce(old_notice->>'status','auto')='auto' and not coalesce((old_notice->>'lock')::boolean,false) and coalesce(old_notice->>'hours','')<>'custom')) and not technical_fault then status else notice_previous_status end, operation_notice=p_notice,status=case when technical_fault then status when p_notice is null and old_notice is not null and type in ('offer','hut') and notice_previous_status in ('closed','preparing') then notice_previous_status when st='auto' then status else st end where id=p_id;
 if p_notice is null then delete from public.operation_notice_details where item_id=p_id; end if;
end; $$;
revoke all on function public.set_operation_notice(uuid,jsonb,text) from public,anon;
grant execute on function public.set_operation_notice(uuid,jsonb,text) to authenticated;
alter table public.resort_items add column if not exists technical_notice jsonb;
update public.resort_items set technical_notice=coalesce(technical_notice,operation_notice),operation_notice=null where operation_notice->>'kind'='Technische Störung' and technical_fault;
create or replace function public.set_item_notice_channel(p_id uuid,p_channel text,p_notice jsonb,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare old_notice jsonb;
begin
 if not public.is_resort_admin() then raise exception 'Keine Berechtigung'; end if;
 select operation_notice into old_notice from public.resort_items where id=p_id for update;
 if not found then raise exception 'Anlage nicht gefunden'; end if;
 if old_notice->>'kind'='Technische Störung' then
  update public.resort_items set technical_notice=coalesce(technical_notice,old_notice),operation_notice=null where id=p_id;
  delete from public.operation_notice_details where item_id=p_id;
 end if;
 if p_channel='general' then
  if p_notice->>'kind'='Technische Störung' then raise exception 'Falscher Verwaltungsbereich'; end if;
  perform public.set_operation_notice(p_id,p_notice,p_reason);
 elsif p_channel='technical' then
  if p_notice is null then
   perform public.set_technical_fault(p_id,false,null,null,null,null,false,null);
   update public.resort_items set technical_notice=null where id=p_id;
  else
   if coalesce(p_notice->>'color','') !~ '^#[0-9a-fA-F]{6}$' or length(coalesce(p_notice->>'message',''))>2000 then raise exception 'Ungültige Meldung'; end if;
   perform public.set_technical_fault(p_id,true,p_reason,p_notice->>'status',coalesce(p_notice->>'estimate','unknown'),nullif(p_notice->>'until','')::time,coalesce((p_notice->>'public')::boolean,false),nullif(p_notice->>'day','')::date);
   update public.resort_items set technical_notice=jsonb_build_object('kind','Technische Störung','symbol',p_notice->>'symbol','color',p_notice->>'color','message',p_notice->>'message') where id=p_id;
  end if;
 else raise exception 'Unbekannter Verwaltungsbereich'; end if;
end; $$;
revoke all on function public.set_item_notice_channel(uuid,text,jsonb,text) from public,anon;
grant execute on function public.set_item_notice_channel(uuid,text,jsonb,text) to authenticated;
-- Atomic reopening of an expired, unchanged technical fault.
create or replace function public.reopen_expired_fault(a jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare c integer;
begin
 if auth.role() is distinct from 'service_role' and not public.is_resort_admin() then raise exception 'Keine Berechtigung'; end if;
 perform 1 from public.operations_state where id=1 for update;
 if exists(select 1 from public.operations_state where id=1 and (coalesce((settings->'locks'->>(a->>'id'))::boolean,false) or coalesce((settings->>'extreme')::boolean,false))) then raise exception 'Betrieb gesperrt'; end if;
 update public.resort_items set technical_fault=false,technical_estimate='unknown',technical_until=null,technical_notice=null,status='open',operations_forecast=null,operations_forecast_until=null
 where id::text=a->>'id' and status=a->>'from' and technical_fault and technical_estimate='time'
 and technical_day=(a->>'expectedFaultDay')::date and technical_until=(a->>'expectedFaultUntil')::time
 and technical_day+technical_until <= (now() at time zone 'Europe/Vienna')
 and a ? 'expectedFaultNotice' and technical_notice is not distinct from nullif(a->'expectedFaultNotice','null'::jsonb)
 and a ? 'expectedNotice' and operation_notice is not distinct from nullif(a->'expectedNotice','null'::jsonb);
 get diagnostics c=row_count;
 if c<>1 then raise exception 'Störung inzwischen geändert oder noch aktiv'; end if;
 delete from public.technical_fault_details where item_id::text=a->>'id';
end; $$;
revoke all on function public.reopen_expired_fault(jsonb) from public,anon;
grant execute on function public.reopen_expired_fault(jsonb) to authenticated,service_role;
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
  elsif a->>'faultReopen'='true' and a->>'to'='open' then
   perform public.reopen_expired_fault(a);
  else
   update public.resort_items set status=a->>'to', notice_previous_status=case when a->>'reason'='Ende der Betriebseinschränkung' then null else notice_previous_status end, operations_forecast=case when type='lift' and a->>'to'='preparing' then case when a ? 'forecastMinute' then 'Voraussichtlich wieder geöffnet ab '||lpad(((a->>'forecastMinute')::integer/60)::text,2,'0')||':'||lpad(((a->>'forecastMinute')::integer%60)::text,2,'0')||' Uhr (unter Vorbehalt)' else 'Vorübergehende Unterbrechung – erneute Wetterprüfung folgt' end else null end, operations_forecast_until=case when type='lift' and a->>'to'='preparing' then now()+interval '75 minutes' else null end where id::text=a->>'id' and status=a->>'from' and not technical_fault and operation_notice is not distinct from nullif(a->'expectedNotice','null'::jsonb) and a ? 'expectedNotice' and a ? 'expectedPreviousStatus' and notice_previous_status is not distinct from (a->>'expectedPreviousStatus');
  end if;
  if a->>'faultReopen'='true' then c:=1; else get diagnostics c=row_count; end if;
  if c<>1 then raise exception 'Concurrent status change'; end if;
  n:=n+c;
  p_report:=jsonb_set(p_report,'{history}',coalesce(p_report->'history','[]'::jsonb)||jsonb_build_array(jsonb_build_object('name',a->>'name','decision','Automatisch: '||(a->>'to'),'at',now(),'from',a->>'from','to',a->>'to','reason',a->>'reason','detail',a->>'detail')));
  p_report:=jsonb_set(p_report,'{recs}',coalesce((select jsonb_agg(case when r->>'id'=a->>'id' and coalesce(r->>'table','resort_items')=coalesce(a->>'table','resort_items') and r->>'to'=a->>'to' then r||jsonb_build_object('decision','Automatisch übernommen') else r end order by ord) from jsonb_array_elements(p_report->'recs') with ordinality as e(r,ord)),'[]'::jsonb));
 end loop;
 for a in select * from jsonb_array_elements(coalesce(p_report->'plan'->'nightActions','[]'::jsonb)) loop
  if not exists(select 1 from public.operations_state where id=1 and coalesce((settings->'locks'->>(a->>'id'))::boolean,false)) then
   update public.resort_items set night_enabled=(a->>'enabled')::boolean,night_start=(a->>'start')::time,night_end=(a->>'end')::time where id::text=a->>'id' and not technical_fault and night_enabled=(a->>'from')::boolean and a ? 'expectedNotice' and operation_notice is not distinct from nullif(a->'expectedNotice','null'::jsonb);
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
-- Protected audit trail, independent of periodic evaluations.
create table if not exists public.operation_notice_history (
 id bigint generated always as identity primary key,
 item_id uuid not null,
 changed_at timestamptz not null default clock_timestamp(),
 previous_notice jsonb, new_notice jsonb, reason text not null default ''
);
alter table public.operation_notice_history enable row level security;
revoke all on public.operation_notice_history from public, anon, authenticated;
grant select on public.operation_notice_history to authenticated, service_role;
drop policy if exists notice_history_admin_read on public.operation_notice_history;
create policy notice_history_admin_read on public.operation_notice_history for select to authenticated using (public.is_resort_admin());
create or replace function public.audit_operation_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.operation_notice_history(item_id,previous_notice,new_notice,reason)
 values(new.id,old.operation_notice,new.operation_notice,coalesce((select reason from public.operation_notice_details where item_id=new.id),''));
 return new;
end; $$;
revoke all on function public.audit_operation_notice() from public, anon, authenticated;
drop trigger if exists audit_operation_notice on public.resort_items;
create trigger audit_operation_notice after update of operation_notice on public.resort_items for each row when (old.operation_notice is distinct from new.operation_notice) execute function public.audit_operation_notice();
commit;

-- Guard manual acceptance against concurrent notice, fault and lock changes.
create or replace function public.accept_operation_recommendation(a jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare c integer;
begin
 if not public.is_resort_admin() then raise exception 'Keine Berechtigung'; end if;
 perform 1 from public.operations_state where id=1 for update;
 if a->>'to' is null or a->>'to' not in ('open','closed','preparing') then raise exception 'Ungültiger Status'; end if;
 if exists(select 1 from public.operations_state where id=1 and (coalesce((settings->'locks'->>(a->>'id'))::boolean,false) or (a->>'to'='open' and coalesce((settings->>'extreme')::boolean,false)))) then raise exception 'Betrieb gesperrt'; end if;
 update public.resort_items set status=a->>'to', notice_previous_status=case when a->>'reason'='Ende der Betriebseinschränkung' then null else notice_previous_status end
 where id::text=a->>'id' and status=a->>'from' and not technical_fault
 and a ? 'expectedNotice' and operation_notice is not distinct from nullif(a->'expectedNotice','null'::jsonb)
 and a ? 'expectedPreviousStatus' and notice_previous_status is not distinct from a->>'expectedPreviousStatus';
 get diagnostics c=row_count;
 if c<>1 then raise exception 'Betriebszustand inzwischen geändert'; end if;
end; $$;
revoke all on function public.accept_operation_recommendation(jsonb) from public,anon;
grant execute on function public.accept_operation_recommendation(jsonb) to authenticated;
