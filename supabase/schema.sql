-- Cat World: one shared household row + push subscriptions.
-- Run in Supabase SQL Editor. RLS: only signed-in users (the two of you).
create table if not exists public.cw_household (
  id uuid primary key default gen_random_uuid(),
  state jsonb,
  updated_at timestamptz default now()
);
create table if not exists public.cw_push (
  endpoint text primary key,
  subscription jsonb not null,
  person text not null,
  reminder_hour int not null default 20,
  updated_at timestamptz default now()
);
alter table public.cw_household enable row level security;
alter table public.cw_push enable row level security;
drop policy if exists cw_household_auth on public.cw_household;
create policy cw_household_auth on public.cw_household
  for all to authenticated using (true) with check (true);
drop policy if exists cw_push_auth on public.cw_push;
create policy cw_push_auth on public.cw_push
  for all to authenticated using (true) with check (true);
create table if not exists public.cw_push_log (
  event_key text primary key,
  created_at timestamptz default now()
);
alter table public.cw_push_log enable row level security;
-- No policies: only the push-notify edge function (service role) uses it.
grant select, insert, update, delete on public.cw_household to authenticated;
grant select, insert, update, delete on public.cw_push to authenticated;
-- Realtime for instant sync between phones:
alter publication supabase_realtime add table public.cw_household;
