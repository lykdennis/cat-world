-- Cat World push notifications migration (2026-12-28).
-- Run once in Supabase SQL Editor. Safe to re-run.
-- cw_push already exists; this adds the send log used for dedupe/caps.
create table if not exists public.cw_push_log (
  event_key text primary key,
  created_at timestamptz default now()
);
alter table public.cw_push_log enable row level security;
-- No policies on purpose: only the edge function (service role) touches it.
