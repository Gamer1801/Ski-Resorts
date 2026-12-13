begin;
alter table public.resort_items drop constraint if exists resort_items_status_check;
alter table public.resort_items add constraint resort_items_status_check check (status in ('open','preparing','closed','unknown'));
commit;
