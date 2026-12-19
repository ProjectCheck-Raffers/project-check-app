-- Stage 2 subscription status, written only by the Stripe webhook (service role).
create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  project_id text,
  status text not null default 'inactive' check (status in ('inactive','active','paused','cancelled')),
  active boolean not null default false,
  paused boolean not null default false,
  cancelled boolean not null default false,
  stripe_customer_id text,
  stripe_subscription_id text unique,
  last_event_created bigint not null default 0, -- unix seconds of the newest Stripe event applied; older events never overwrite
  updated_at timestamptz not null default now()
);
alter table public.subscriptions add column if not exists last_event_created bigint not null default 0;
alter table public.subscriptions enable row level security;
-- Signed-in users can read their own row. No insert/update/delete policies: only the service role writes.
drop policy if exists subscriptions_select_own on public.subscriptions;
create policy subscriptions_select_own on public.subscriptions for select to authenticated using (user_id = auth.uid());
revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
grant select, insert, update on public.subscriptions to service_role;

-- Stripe event ids already handled, so a repeated delivery is not processed twice. Service role only.
create table if not exists public.stripe_events (
  event_id text primary key,
  event_type text,
  processed_at timestamptz not null default now()
);
alter table public.stripe_events enable row level security;
revoke all on public.stripe_events from anon, authenticated;
-- delete is granted so the webhook can release an event id after a failed sync, letting Stripe's retry run.
grant select, insert, delete on public.stripe_events to service_role;
