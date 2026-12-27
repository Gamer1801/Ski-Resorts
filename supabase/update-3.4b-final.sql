-- Kaiserstein 3.4b Final – private staffing gate for simulated openings.
-- Idempotent; run after deploying the new operations function once.
BEGIN;
CREATE OR REPLACE FUNCTION public.kaiserstein_check_opening()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 local_now timestamp := clock_timestamp() AT TIME ZONE 'Europe/Vienna';
 local_min int := extract(hour from local_now)::int*60 + extract(minute from local_now)::int;
 cfg jsonb;
 snap jsonb;
 stamp timestamptz;
 unit jsonb;
 grp jsonb;
 st jsonb;
 expected int;
 count_stations int := 0;
 canonical text;
BEGIN
 IF NEW.type <> 'lift' OR NEW.status <> 'open' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN IF OLD.status='open' THEN RETURN NEW; END IF; END IF;
 -- Outside the guest day, status editing can prepare the next day's plan.
 IF local_min<510 OR local_min>=990 THEN RETURN NEW; END IF;
 SELECT settings INTO cfg FROM public.operations_state WHERE id=1;
 IF cfg->'personnel' IS NULL OR cfg->'personnel'='null'::jsonb THEN RETURN NEW; END IF;
 canonical := lower(regexp_replace(NEW.name,'[^[:alnum:]]','','g'));
 IF canonical='weltcuplift' THEN canonical:='weltcup'; END IF;
 IF canonical='übungshang' THEN canonical:='übungshanglift'; END IF;
 -- Only the modeled installations are covered by this existing roster.
 IF canonical NOT IN ('kaisersteinbahni','kaisersteinbahnii','jägerwaldbahn','wettersteinbahn','kaiserbodenlift','muldenlift','steinalmlift','dorfalmbahn','spitzalmbahn','steinkopfbahn','hochkopflift','schartenlift','übungshanglift','weltcup','kaiserfelsbahn') THEN RETURN NEW; END IF;
 SELECT snapshot,updated_at INTO snap,stamp FROM public.operations_staff_live WHERE day=local_now::date;
 IF snap IS NULL OR stamp<clock_timestamp()-interval '4 minutes' THEN
  RAISE EXCEPTION 'Keine aktuelle Stationsbesetzung. Bitte Betriebszentrale aktualisieren und zunächst In Vorbereitung setzen.';
 END IF;
 IF (snap->'manualDutyEnd' IS NOT NULL AND snap->'manualDutyEnd'<>'null'::jsonb)
 OR (cfg->'personnel'->'manualDutyEnd'->>'day'=local_now::date::text AND COALESCE((cfg->'personnel'->'manualDutyEnd'->>'minute')::int,1440)<=local_min) THEN
  RAISE EXCEPTION 'Heute bereits Dienstende. Öffnung nicht möglich.';
 END IF;
 SELECT v INTO unit FROM jsonb_array_elements(COALESCE(snap->'lifts','[]'::jsonb)) v
 WHERE lower(regexp_replace(v->>'name','[^[:alnum:]]','','g'))=canonical LIMIT 1;
 IF unit IS NULL THEN RAISE EXCEPTION 'Anlage nicht im aktuellen Personalplan; Besetzung prüfen.'; END IF;
 -- Before the individual lift starts, this is a planned status. The live
 -- simulation still prevents it from actually running before readiness.
 IF local_min<COALESCE((unit->'hours'->>'start')::int,510) THEN RETURN NEW; END IF;
 IF COALESCE((unit->'closure'->>'terminal')::boolean,false)
 OR unit->>'phase' IN ('night','off','weatherHome','garage','garaged','shutdown','finished','loading','staffRide','preparation','travel','waiting','accessRide','accessWait','waitTravel')
 OR (unit->'closure' IS NOT NULL AND unit->'closure'<>'null'::jsonb AND COALESCE((unit->'closure'->>'readyAt')::int,1440)>local_min) THEN
  RAISE EXCEPTION 'Anlage noch nicht betriebsbereit. Zuerst Vorbereitung und Stationsbesetzung abwarten.';
 END IF;
 SELECT v INTO grp FROM jsonb_array_elements(COALESCE(snap->'stationGroups','[]'::jsonb)) v WHERE v->>'team'=unit->>'team' LIMIT 1;
 FOR st IN SELECT v FROM jsonb_array_elements(COALESCE(grp->'stations','[]'::jsonb)) v LOOP
  IF st->>'name' LIKE '%Förderband%' THEN CONTINUE; END IF;
  IF canonical='kaisersteinbahni' AND st->>'name' NOT IN ('Talstation','Mittelstation') THEN CONTINUE; END IF;
  IF canonical='kaisersteinbahnii' AND st->>'name' NOT IN ('Mittelstation','Bergstation') THEN CONTINUE; END IF;
  expected:=CASE WHEN canonical IN ('kaisersteinbahni','kaisersteinbahnii','dorfalmbahn') THEN 2 ELSE 1 END;
  count_stations:=count_stations+1;
  IF COALESCE((st->>'required')::int,0)<expected OR COALESCE((st->>'occupied')::int,0)<expected OR NOT COALESCE((st->>'complete')::boolean,false) THEN
   RAISE EXCEPTION 'Anlage nicht besetzt: %. Bitte In Vorbereitung setzen und Personal abwarten.',st->>'name';
  END IF;
 END LOOP;
 IF count_stations<2 THEN RAISE EXCEPTION 'Stationsbesetzung nicht vollständig bekannt.'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.kaiserstein_check_opening() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS kaiserstein_check_opening ON public.resort_items;
CREATE TRIGGER kaiserstein_check_opening BEFORE INSERT OR UPDATE OF status ON public.resort_items FOR EACH ROW EXECUTE FUNCTION public.kaiserstein_check_opening();
COMMIT;
