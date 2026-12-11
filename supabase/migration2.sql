-- TaskLens Hack — full loop: pros, jobs, events, ratings.
-- Run AFTER supabase/migration.sql in the SQL editor.

create table if not exists pros (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  rating numeric(2,1) default 4.5,
  reviews int default 0,
  rate_usd_hr int default 40,
  city text default 'San Salvador, SV',
  created_at timestamptz default now()
);

create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  repair_id uuid references repairs(id) on delete cascade,
  customer_id uuid references auth.users(id) on delete set null,
  pro_id uuid references pros(id) on delete set null,
  status text not null default 'booked'
    check (status in ('quoted','booked','en_route','in_progress','pending_verify','completed')),
  price_usd int,
  slot text,
  escrow_status text not null default 'held'
    check (escrow_status in ('none','held','captured')),
  verify_json jsonb,
  created_at timestamptz default now()
);

create table if not exists job_events (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references jobs(id) on delete cascade,
  kind text not null,
  payload jsonb,
  created_at timestamptz default now()
);

create table if not exists ratings (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references jobs(id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  comment text default '',
  created_at timestamptz default now()
);

alter table pros enable row level security;
alter table jobs enable row level security;
alter table job_events enable row level security;
alter table ratings enable row level security;

-- Public read for the voting demo; writes go through the service role API.
drop policy if exists "pros public read" on pros;
create policy "pros public read" on pros for select using (true);
drop policy if exists "jobs public read" on jobs;
create policy "jobs public read" on jobs for select using (true);
drop policy if exists "events public read" on job_events;
create policy "events public read" on job_events for select using (true);
drop policy if exists "ratings public read" on ratings;
create policy "ratings public read" on ratings for select using (true);

do $$ begin
  alter publication supabase_realtime add table jobs;
exception when others then null; end $$;
do $$ begin
  alter publication supabase_realtime add table job_events;
exception when others then null; end $$;

-- Seed 12 SV pros across 5 categories (idempotent by name+category).
insert into pros (name, category, rating, reviews, rate_usd_hr, city) values
  ('Carlos Méndez','plumbing',4.9,132,35,'San Salvador, SV'),
  ('Ana Rivas','plumbing',4.7,89,30,'Soyapango, SV'),
  ('José Herrera','plumbing',4.6,61,28,'Santa Tecla, SV'),
  ('Luis Torres','electrical',4.8,104,38,'San Salvador, SV'),
  ('María Castro','electrical',4.7,77,34,'Mejicanos, SV'),
  ('Diego Fuentes','appliance',4.8,95,32,'San Salvador, SV'),
  ('Sofía Aguilar','appliance',4.6,58,29,'Ilopango, SV'),
  ('Pedro Ramos','assembly',4.7,83,25,'San Salvador, SV'),
  ('Lucía Gómez','assembly',4.9,141,27,'Antiguo Cuscatlán, SV'),
  ('Elena Cruz','cleaning',4.8,118,22,'San Salvador, SV'),
  ('Rosa Morales','cleaning',4.7,92,20,'Soyapango, SV'),
  ('Miguel Ángel','cleaning',4.5,47,18,'Apopa, SV')
on conflict do nothing;
