BEGIN;
CREATE TABLE IF NOT EXISTS public.operations_radio_notes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 day date GENERATED ALWAYS AS ((created_at AT TIME ZONE 'Europe/Vienna')::date) STORED,
 created_by uuid NOT NULL DEFAULT auth.uid(),
 source text NOT NULL CHECK (char_length(source) BETWEEN 1 AND 100),
 kind text NOT NULL CHECK (kind IN ('info','fault')),
 body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 500)
);
CREATE INDEX IF NOT EXISTS operations_radio_notes_day_idx ON public.operations_radio_notes(day, created_at);
ALTER TABLE public.operations_radio_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.operations_radio_notes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.operations_radio_notes TO authenticated;
GRANT INSERT (source,kind,body) ON public.operations_radio_notes TO authenticated;
DROP POLICY IF EXISTS radio_notes_admin_read ON public.operations_radio_notes;
CREATE POLICY radio_notes_admin_read ON public.operations_radio_notes FOR SELECT TO authenticated USING (public.is_resort_admin());
DROP POLICY IF EXISTS radio_notes_admin_insert ON public.operations_radio_notes;
CREATE POLICY radio_notes_admin_insert ON public.operations_radio_notes FOR INSERT TO authenticated WITH CHECK (public.is_resort_admin() AND created_by=auth.uid());
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='operations_radio_notes') THEN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.operations_radio_notes;
 END IF;
END $$;
COMMIT;
