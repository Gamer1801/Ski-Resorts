-- 3.4s: Umbenennung der vorhandenen Anlage, keine neue Anlage.
-- Operations-Cron vorher pausieren, Admin-Tabs schließen und laufende Prüfung abwarten.
BEGIN;
SET LOCAL lock_timeout = '10s';
LOCK TABLE public.operations_lease IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM public.operations_lease WHERE id=1 AND expires_at>clock_timestamp()) THEN
  RAISE EXCEPTION 'Es läuft noch eine Betriebsprüfung. Bitte nach deren Ende erneut ausführen.';
 END IF;
END $$;
LOCK TABLE public.operations_state, public.resort_items, public.operations_reports, public.operations_staff_live IN SHARE ROW EXCLUSIVE MODE;

-- Namen auch in JSON-Schlüsseln (z.B. Anlagenprofile und Vorplanung) übernehmen.
-- Bei einer Kollision wird die gesamte Transaktion abgebrochen, nichts überschrieben.
CREATE FUNCTION pg_temp.ks_name(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
 SELECT replace(replace(replace(replace(t,
 'von der Dorfbahn St. Jakob','von der Bergstation der Gondelbahn Jakobsstein'),
 'die Dorfbahn St. Jakob','die Gondelbahn Jakobsstein'),
 'Dorfbahn St. Jakob','Jakobsstein'),
 'kaiserstein:lift:dorfbahnstjakob','kaiserstein:lift:jakobsstein')
$$;
CREATE FUNCTION pg_temp.ks_rename(v jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE result jsonb; e record; newkey text;
BEGIN
 IF v IS NULL OR (position('Dorfbahn St. Jakob' in v::text)=0 AND position('kaiserstein:lift:dorfbahnstjakob' in v::text)=0) THEN RETURN v; END IF;
 CASE jsonb_typeof(v)
 WHEN 'object' THEN
  result := '{}'::jsonb;
  FOR e IN SELECT key,value FROM jsonb_each(v) LOOP
   newkey := pg_temp.ks_name(e.key);
   IF result ? newkey THEN RAISE EXCEPTION 'Namenskollision in Betriebsdaten: %',newkey; END IF;
   result := result || jsonb_build_object(newkey,pg_temp.ks_rename(e.value));
  END LOOP;
 WHEN 'array' THEN
  SELECT coalesce(jsonb_agg(pg_temp.ks_rename(a.value) ORDER BY a.ordinality),'[]'::jsonb)
   INTO result FROM jsonb_array_elements(v) WITH ORDINALITY AS a(value,ordinality);
 WHEN 'string' THEN result := to_jsonb(pg_temp.ks_name(v #>> '{}'));
 ELSE result := v;
 END CASE;
 RETURN result;
END $$;

DO $$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.resort_items WHERE type='lift' AND
  (name IN ('Dorfbahn St. Jakob','Jakobsstein') OR map_key IN ('kaiserstein:lift:dorfbahnstjakob','kaiserstein:lift:jakobsstein'));
 IF n<>1 THEN RAISE EXCEPTION 'Erwartet genau eine bestehende Dorfbahn/Jakobsstein-Anlage, gefunden: %. Keine Änderung vorgenommen.',n; END IF;
 UPDATE public.resort_items SET name='Jakobsstein',map_key='kaiserstein:lift:jakobsstein'
 WHERE type='lift' AND (name IN ('Dorfbahn St. Jakob','Jakobsstein') OR map_key IN ('kaiserstein:lift:dorfbahnstjakob','kaiserstein:lift:jakobsstein'));
END $$;
UPDATE public.resort_items SET description=pg_temp.ks_name(description) WHERE description LIKE '%Dorfbahn St. Jakob%';
UPDATE public.operations_state SET settings=pg_temp.ks_rename(settings) WHERE settings::text LIKE '%Dorfbahn St. Jakob%' OR settings::text LIKE '%kaiserstein:lift:dorfbahnstjakob%';
UPDATE public.operations_reports SET report=pg_temp.ks_rename(report) WHERE report::text LIKE '%Dorfbahn St. Jakob%' OR report::text LIKE '%kaiserstein:lift:dorfbahnstjakob%';
UPDATE public.operations_staff_live SET snapshot=pg_temp.ks_rename(snapshot) WHERE snapshot::text LIKE '%Dorfbahn St. Jakob%' OR snapshot::text LIKE '%kaiserstein:lift:dorfbahnstjakob%';
UPDATE public.operations_radio_notes SET source=pg_temp.ks_name(source),body=pg_temp.ks_name(body) WHERE source LIKE '%Dorfbahn St. Jakob%' OR body LIKE '%Dorfbahn St. Jakob%';
UPDATE public.notices SET title=pg_temp.ks_name(title),body=pg_temp.ks_name(body) WHERE title LIKE '%Dorfbahn St. Jakob%' OR body LIKE '%Dorfbahn St. Jakob%';
UPDATE public.visitor_info SET title=pg_temp.ks_name(title),body=pg_temp.ks_name(body) WHERE title LIKE '%Dorfbahn St. Jakob%' OR body LIKE '%Dorfbahn St. Jakob%';
DROP FUNCTION pg_temp.ks_rename(jsonb);
DROP FUNCTION pg_temp.ks_name(text);
COMMIT;
SELECT id,name,map_key,status,operating_hours FROM public.resort_items WHERE type='lift' AND name='Jakobsstein';
