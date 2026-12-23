create or replace function public.operations_apply(p_day date,p_report jsonb,p_actions jsonb,p_notice text) returns integer
language plpgsql security definer set search_path='' as $$
declare a jsonb; n integer:=0; c integer; previous_notice text; live_day_hours jsonb;
begin
 perform pg_advisory_xact_lock(250025);
 perform 1 from public.operations_state where id=1 for update;
 if not exists(select 1 from public.operations_state where id=1 and settings->>'mode'='auto' and settings->'serverVerified'='true'::jsonb) then return 0; end if;
 -- Reject an evaluation computed from a superseded date-specific operating window.
 select settings->'dayHours'->p_day::text into live_day_hours from public.operations_state where id=1;
 if (p_report->'plan') ? 'dayHours' and
   (nullif(live_day_hours->>'start','') is distinct from p_report->'plan'->'dayHours'->>'startTime'
    or nullif(live_day_hours->>'end','') is distinct from p_report->'plan'->'dayHours'->>'endTime') then
   raise exception 'Sonderbetriebszeit wurde geändert; bitte neu bewerten';
 end if;
 select report->>'publishedNotice' into previous_notice from public.operations_reports where day=p_day;
 for a in select * from jsonb_array_elements(p_actions) loop
  if a->>'to' not in ('open','closed','preparing') then raise exception 'Invalid status'; end if;
  if coalesce(a->>'table','resort_items') <> 'ski_connections' and exists(select 1 from public.operations_state where id=1 and coalesce((settings->'locks'->>(a->>'id'))::boolean,false)) then raise exception 'Manual lock changed'; end if;
  if a->>'table'='ski_connections' then
   update public.ski_connections set status=a->>'to' where id::text=a->>'id' and status=a->>'from';
  elsif a->>'faultReopen'='true' and a->>'to'='open' then
   perform public.reopen_expired_fault(a);
  else
   update public.resort_items set status=a->>'to', notice_previous_status=case
    when a->>'dayHoursClosure'='true' and type in ('hut','offer') and operation_notice is null then coalesce(notice_previous_status,status)
    when a->>'reason'='Ende der Betriebseinschränkung' or (a->>'to'='open' and operation_notice is null) then null
    else notice_previous_status end, operations_forecast=case when type='lift' and a->>'to'='preparing' then case when a ? 'forecastMinute' then 'Voraussichtlich wieder geöffnet ab '||lpad(((a->>'forecastMinute')::integer/60)::text,2,'0')||':'||lpad(((a->>'forecastMinute')::integer%60)::text,2,'0')||' Uhr (unter Vorbehalt)' else 'Vorübergehende Unterbrechung – erneute Wetterprüfung folgt' end else null end, operations_forecast_until=case when type='lift' and a->>'to'='preparing' then now()+interval '75 minutes' else null end where id::text=a->>'id' and status=a->>'from' and not technical_fault and operation_notice is not distinct from nullif(a->'expectedNotice','null'::jsonb) and a ? 'expectedNotice' and a ? 'expectedPreviousStatus' and notice_previous_status is not distinct from (a->>'expectedPreviousStatus');
  end if;
  if a->>'faultReopen'='true' then c:=1; else get diagnostics c=row_count; end if;
  if c<>1 then raise exception 'Concurrent status change'; end if;
  n:=n+c;
  p_report:=jsonb_set(p_report,'{history}',coalesce(p_report->'history','[]'::jsonb)||jsonb_build_array(jsonb_build_object('name',a->>'name','decision','Automatisch: '||(a->>'to'),'at',now(),'from',a->>'from','to',a->>'to','reason',a->>'reason','detail',a->>'detail')));
  p_report:=jsonb_set(p_report,'{recs}',coalesce((select jsonb_agg(case when r->>'id'=a->>'id' and coalesce(r->>'table','resort_items')=coalesce(a->>'table','resort_items') and r->>'to'=a->>'to' then r||jsonb_build_object('decision','Automatisch übernommen') else r end order by ord) from jsonb_array_elements(p_report->'recs') with ordinality as e(r,ord)),'[]'::jsonb));
 end loop;
 for a in select * from jsonb_array_elements(coalesce(p_report->'plan'->'nightActions','[]'::jsonb)) loop
  if not (a->>'enabled')::boolean or not exists(select 1 from public.operations_state where id=1 and coalesce((settings->'locks'->>(a->>'id'))::boolean,false)) then
   update public.resort_items set night_enabled=(a->>'enabled')::boolean,night_start=(a->>'start')::time,night_end=(a->>'end')::time where id::text=a->>'id' and (not (a->>'enabled')::boolean or not technical_fault) and night_enabled=(a->>'from')::boolean and a ? 'expectedNotice' and operation_notice is not distinct from nullif(a->'expectedNotice','null'::jsonb);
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
  on conflict (operations_generated) where operations_generated do update
   set body=case when previous_notice is distinct from p_notice then excluded.body else public.notices.body end,
       title=case when previous_notice is distinct from p_notice then excluded.title else public.notices.title end,
       level=case when previous_notice is distinct from p_notice then excluded.level else public.notices.level end,
       ticker_icon=case when previous_notice is distinct from p_notice then excluded.ticker_icon else public.notices.ticker_icon end,
       active=true
   where previous_notice is distinct from p_notice or not public.notices.active;
 end if;
 p_report:=jsonb_set(p_report,'{publishedNotice}',coalesce(to_jsonb(p_notice),'null'::jsonb),true);
 insert into public.operations_reports(day,report,acknowledged) values(p_day,p_report,coalesce((p_report->>'ack')::boolean,false)) on conflict(day) do update set report=excluded.report,acknowledged=excluded.acknowledged,updated_at=now();
 return n;
end; $$;
revoke all on function public.operations_apply(date,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.operations_apply(date,jsonb,jsonb,text) to service_role;
