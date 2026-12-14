alter table public.resort_items
  add column if not exists map_icon_key text,
  add column if not exists lift_prefix text;
