-- Internal server-calculated snapshots. No new public fields or policies.
BEGIN;
CREATE TABLE IF NOT EXISTS public.operations_staff_live (
 day date PRIMARY KEY,
 snapshot jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.operations_staff_live ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operations_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.operations_staff_live FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.operations_staff_live TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.operations_staff_live TO service_role;
DROP POLICY IF EXISTS operations_staff_live_admin ON public.operations_staff_live;
CREATE POLICY operations_staff_live_admin ON public.operations_staff_live
 FOR SELECT TO authenticated USING (public.is_resort_admin());
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='operations_staff_live') THEN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.operations_staff_live;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='operations_state') THEN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.operations_state;
 END IF;
END $$;
COMMIT;
-- Verify the already-existing minute job, without changing its credentials or scheduling.
SELECT jobname,schedule,active FROM cron.job WHERE jobname='kaiserstein-operations';
