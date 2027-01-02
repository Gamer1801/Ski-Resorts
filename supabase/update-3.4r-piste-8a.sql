-- Neue schwarze Piste, bestehende Status unverändert lassen.
BEGIN;
LOCK TABLE public.resort_items IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
 IF (SELECT count(*) FROM public.resort_items WHERE type='piste' AND
  (map_key='kaiserstein:piste:8a' OR name ~* '^\s*(Piste\s*)?8a(\s|[-:.]|$)'))>1 THEN
   RAISE EXCEPTION 'Piste 8a ist mehrfach vorhanden. Bitte zuerst bereinigen.';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM public.resort_items WHERE type='piste' AND
  (map_key='kaiserstein:piste:8a' OR name ~* '^\s*(Piste\s*)?8a(\s|[-:.]|$)')) THEN
   INSERT INTO public.resort_items(type,name,status,icon_key,description,map_key,exclude_count)
   VALUES ('piste','8a - Steineralm','closed','black','Schwarze Abfahrt von der Dorfbahn St. Jakob auf die Wettersteinabfahrt (8).','kaiserstein:piste:8a',false);
 ELSE
   UPDATE public.resort_items SET name='8a - Steineralm',icon_key='black',map_key='kaiserstein:piste:8a'
   WHERE type='piste' AND (map_key='kaiserstein:piste:8a' OR name ~* '^\s*(Piste\s*)?8a(\s|[-:.]|$)');
 END IF;
END $$;
COMMIT;
