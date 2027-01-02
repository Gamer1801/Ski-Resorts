-- 3.4q: Add new feeder without changing any existing public statuses.
BEGIN;
LOCK TABLE public.resort_items IN SHARE ROW EXCLUSIVE MODE;
DO $$
DECLARE pos integer;
BEGIN
 IF (SELECT count(*) FROM public.resort_items WHERE type='lift' AND lower(regexp_replace(name,'[^[:alnum:]]','','g'))='dorfbahnstjakob')>1 THEN
   RAISE EXCEPTION 'Dorfbahn St. Jakob ist mehrfach vorhanden.';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM public.resort_items WHERE type='lift' AND lower(regexp_replace(name,'[^[:alnum:]]','','g'))='dorfbahnstjakob') THEN
   SELECT sort_position INTO pos FROM public.resort_items WHERE type='lift' AND name='Dorfalmbahn' LIMIT 1;
   IF pos IS NOT NULL THEN
     UPDATE public.resort_items SET sort_position=sort_position+1 WHERE type='lift' AND sort_position>pos;
   END IF;
   INSERT INTO public.resort_items(type,name,status,icon_key,operating_hours,map_key,exclude_count,sort_position)
     VALUES('lift','Dorfbahn St. Jakob','closed','gondola','08:30 – 16:30','kaiserstein:lift:dorfbahnstjakob',false,
       CASE WHEN pos IS NULL THEN NULL ELSE pos+1 END);
 ELSE
   UPDATE public.resort_items SET name='Dorfbahn St. Jakob',icon_key='gondola',
      operating_hours=COALESCE(NULLIF(trim(operating_hours),''),'08:30 – 16:30'),
      map_key='kaiserstein:lift:dorfbahnstjakob'
   WHERE type='lift' AND lower(regexp_replace(name,'[^[:alnum:]]','','g'))='dorfbahnstjakob';
 END IF;
END $$;
COMMIT;
