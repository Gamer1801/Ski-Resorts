-- 3.4c: bounded, renewable edge-function lease and token-fenced writes.
-- Run after 3.4b-final, before deploying the 3.4c operations function.
-- Existing tables, configuration, reports, staff, cron and public policies stay intact.
BEGIN;
CREATE OR REPLACE FUNCTION public.operations_claim(p_token uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE public.operations_lease SET token=p_token,expires_at=clock_timestamp()+interval '90 seconds'
 WHERE id=1 AND expires_at<=clock_timestamp();
 RETURN FOUND;
END; $$;

CREATE OR REPLACE FUNCTION public.operations_renew(p_token uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE public.operations_lease SET expires_at=clock_timestamp()+interval '90 seconds'
 WHERE id=1 AND token=p_token AND expires_at>clock_timestamp();
 RETURN FOUND;
END; $$;

-- The row lock remains until the enclosing write transaction commits.
-- A stale or terminated function cannot overwrite a subsequent worker's data.
CREATE OR REPLACE FUNCTION public.operations_assert_lease(p_token uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.operations_lease
 WHERE id=1 AND token=p_token AND expires_at>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Bewertungssperre abgelaufen; nächste Prüfung übernimmt'; END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.operations_write_staff(p_token uuid,p_day date,p_snapshot jsonb,p_updated_at timestamptz) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.operations_assert_lease(p_token);
 INSERT INTO public.operations_staff_live(day,snapshot,updated_at)
 VALUES(p_day,p_snapshot,p_updated_at)
 ON CONFLICT(day) DO UPDATE SET snapshot=excluded.snapshot,updated_at=excluded.updated_at
 WHERE public.operations_staff_live.updated_at<=excluded.updated_at;
END; $$;

CREATE OR REPLACE FUNCTION public.operations_write_report(p_token uuid,p_day date,p_report jsonb,p_updated_at timestamptz,p_actions jsonb,p_notice text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.operations_assert_lease(p_token);
 IF p_actions IS NOT NULL THEN
  RETURN public.operations_apply(p_day,p_report,p_actions,p_notice);
 END IF;
 INSERT INTO public.operations_reports(day,report,acknowledged,updated_at)
 VALUES(p_day,p_report,coalesce((p_report->>'ack')::boolean,false),p_updated_at)
 ON CONFLICT(day) DO UPDATE SET report=excluded.report,acknowledged=excluded.acknowledged,updated_at=excluded.updated_at;
 RETURN 0;
END; $$;

REVOKE ALL ON FUNCTION public.operations_claim(uuid),public.operations_renew(uuid),public.operations_assert_lease(uuid),public.operations_write_staff(uuid,date,jsonb,timestamptz),public.operations_write_report(uuid,date,jsonb,timestamptz,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.operations_claim(uuid),public.operations_renew(uuid),public.operations_write_staff(uuid,date,jsonb,timestamptz),public.operations_write_report(uuid,date,jsonb,timestamptz,jsonb,text) TO service_role;
COMMIT;
