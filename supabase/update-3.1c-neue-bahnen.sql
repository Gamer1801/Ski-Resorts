-- Kaiserstein 3.1c: add both lifts to the existing public resort_items table.
-- No map position, new pistes, auto-opening rules or coordinates are created.
BEGIN;
LOCK TABLE public.resort_items IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
 IF (SELECT count(*) FROM public.resort_items WHERE type='lift' AND lower(regexp_replace(name,'[^[:alnum:]]','','g')) IN ('weltcup','weltcuplift'))>1
 OR (SELECT count(*) FROM public.resort_items WHERE type='lift' AND lower(regexp_replace(name,'[^[:alnum:]]','','g'))='kaiserfelsbahn')>1 THEN
   RAISE EXCEPTION 'Doppelte Liftanlagen vorhanden. Bitte Weltcup/Kaiserfelsbahn zuerst eindeutig zuordnen.';
 END IF;
 UPDATE public.resort_items SET name='Weltcup',icon_key='chair3'
 WHERE type='lift' AND lower(regexp_replace(name,'[^[:alnum:]]','','g')) IN ('weltcup','weltcuplift') AND (name IS DISTINCT FROM 'Weltcup' OR icon_key IS DISTINCT FROM 'chair3');
 UPDATE public.resort_items SET name='Kaiserfelsbahn',icon_key='chair4',operating_hours=COALESCE(NULLIF(trim(operating_hours),''),'09:00 – 16:00')
 WHERE type='lift' AND lower(regexp_replace(name,'[^[:alnum:]]','','g'))='kaiserfelsbahn' AND (name IS DISTINCT FROM 'Kaiserfelsbahn' OR icon_key IS DISTINCT FROM 'chair4' OR operating_hours IS NULL OR trim(operating_hours)='');
 IF NOT EXISTS (SELECT 1 FROM public.resort_items WHERE type='lift' AND name='Weltcup') THEN
  INSERT INTO public.resort_items(type,name,status,icon_key,operating_hours,map_key,exclude_count,sort_position)
  VALUES('lift','Weltcup','closed','chair3',NULL,NULL,false,(SELECT COALESCE(max(sort_position),0)+1 FROM public.resort_items WHERE type='lift'));
 END IF;
 IF NOT EXISTS (SELECT 1 FROM public.resort_items WHERE type='lift' AND name='Kaiserfelsbahn') THEN
  INSERT INTO public.resort_items(type,name,status,icon_key,operating_hours,map_key,exclude_count,sort_position)
  VALUES('lift','Kaiserfelsbahn','closed','chair4','09:00 – 16:00',NULL,false,(SELECT COALESCE(max(sort_position),0)+1 FROM public.resort_items WHERE type='lift'));
 END IF;
END $$;
-- Default low priority for the new, manually managed lifts; preserve user choices.
UPDATE public.operations_state AS o
SET settings=jsonb_set(COALESCE(o.settings,'{}'::jsonb),'{priorities}',
  COALESCE(o.settings->'priorities','{}'::jsonb) ||
  COALESCE((SELECT jsonb_object_agg(i.id::text,CASE WHEN i.name='Weltcup' THEN 1 ELSE 2 END)
            FROM public.resort_items i WHERE i.type='lift' AND i.name IN ('Weltcup','Kaiserfelsbahn')
            AND NOT (COALESCE(o.settings->'priorities','{}'::jsonb) ? i.id::text)),'{}'::jsonb),true)
WHERE o.id=1;
COMMIT;
