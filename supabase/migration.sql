-- TaskLens Hack — Supabase Builder Day (San Salvador)
-- Run in the Supabase SQL editor. Creates Database + Auth tables,
-- private Storage bucket, RLS (default deny) and Realtime publication.

create extension if not exists "pgcrypto";

create table if not exists repairs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  title text not null,
  description text not null,
  category text not null default 'plumbing',
  photo_url text,
  quote_json jsonb,
  price_min_usd int,
  price_max_usd int,
  status text not null default 'quoted',
  created_at timestamptz default now()
);

alter table repairs enable row level security;

-- Public read (marketplace feed for voting demo), owner-scoped via service role writes.
drop policy if exists "repairs public read" on repairs;
create policy "repairs public read" on repairs for select using (true);

drop policy if exists "repairs owner read" on repairs;
create policy "repairs owner read" on repairs
  for select using (auth.uid() = user_id);

-- No direct inserts/updates: POST /api/repairs validates with Zod and
-- writes through the service role (server-only key). Keeps amounts safe.

-- Private Storage bucket for repair photos (signed URLs only).
insert into storage.buckets (id, name, public)
  values ('repairs', 'repairs', false)
  on conflict (id) do nothing;

-- Realtime: live feed on new repairs.
do $$ begin
  alter publication supabase_realtime add table repairs;
exception when others then null; end $$;
