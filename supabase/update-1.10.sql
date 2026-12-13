ALTER TABLE public.resort_items ADD COLUMN IF NOT EXISTS night_enabled boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS night_start time, ADD COLUMN IF NOT EXISTS night_end time;
