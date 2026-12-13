ALTER TABLE public.resort_items ADD COLUMN IF NOT EXISTS sort_position integer;
CREATE OR REPLACE FUNCTION public.set_resort_order(p_type text, p_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
 IF NOT public.is_resort_admin() THEN RAISE EXCEPTION 'Keine Admin-Berechtigung'; END IF;
 IF p_type NOT IN ('lift','hut','offer') THEN RAISE EXCEPTION 'Ungültige Kategorie'; END IF;
 LOCK TABLE public.resort_items IN SHARE ROW EXCLUSIVE MODE;
 IF cardinality(p_ids) <> (SELECT count(*) FROM public.resort_items WHERE type::text=p_type)
 OR cardinality(p_ids) <> (SELECT count(DISTINCT id) FROM unnest(p_ids) AS u(id))
 OR EXISTS (SELECT 1 FROM unnest(p_ids) AS u(id) WHERE NOT EXISTS (SELECT 1 FROM public.resort_items r WHERE r.id=u.id AND r.type::text=p_type)) THEN
 RAISE EXCEPTION 'Liste wurde verändert. Bitte neu laden.';
 END IF;
 UPDATE public.resort_items r SET sort_position=u.pos::integer FROM unnest(p_ids) WITH ORDINALITY AS u(id,pos) WHERE r.id=u.id AND r.type::text=p_type;
END; $$;
REVOKE ALL ON FUNCTION public.set_resort_order(text,uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_resort_order(text,uuid[]) TO authenticated;
