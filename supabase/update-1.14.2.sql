alter table public.resort_items add column if not exists exclude_count boolean not null default false;
