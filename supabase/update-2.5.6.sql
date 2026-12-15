begin;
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
   update public.resort_items set status=a->>'to', operations_forecast=case when type='lift' and a->>'to'='preparing' then case when a ? 'forecastMinute' then 'Voraussichtlich wieder geöffnet ab '||lpad(((a->>'forecastMinute')::integer/60)::text,2,'0')||':'||lpad(((a->>'forecastMinute')::integer%60)::text,2,'0')||' Uhr (unter Vorbehalt)' else 'Vorübergehende Unterbrechung – erneute Wetterprüfung folgt' end else null end, operations_forecast_until=case when type='lift' and a->>'to'='preparing' then now()+interval '75 minutes' else null end where id::text=a->>'id' and status=a->>'from';
  end if;
  get diagnostics c=row_count;
  if c<>1 then raise exception 'Concurrent status change'; end if;
  n:=n+c;
  p_report:=jsonb_set(p_report,'{history}',coalesce(p_report->'history','[]'::jsonb)||jsonb_build_array(jsonb_build_object('name',a->>'name','decision','Automatisch: '||(a->>'to'),'at',now(),'from',a->>'from','to',a->>'to','reason',a->>'reason','detail',a->>'detail')));
  p_report:=jsonb_set(p_report,'{recs}',coalesce((select jsonb_agg(case when r->>'id'=a->>'id' and coalesce(r->>'table','resort_items')=coalesce(a->>'table','resort_items') and r->>'to'=a->>'to' then r||jsonb_build_object('decision','Automatisch übernommen') else r end order by ord) from jsonb_array_elements(p_report->'recs') with ordinality as e(r,ord)),'[]'::jsonb));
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
  on conflict (operations_generated) where operations_generated do update set body=excluded.body,active=true where public.notices.body is distinct from excluded.body or not public.notices.active;
 end if;
 insert into public.operations_reports(day,report,acknowledged) values(p_day,p_report,coalesce((p_report->>'ack')::boolean,false)) on conflict(day) do update set report=excluded.report,acknowledged=excluded.acknowledged,updated_at=now();
 return n;
end; $$;
revoke all on function public.operations_apply(date,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.operations_apply(date,jsonb,jsonb,text) to service_role;
commit;
