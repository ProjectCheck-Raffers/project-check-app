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
  updated_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
-- Signed-in users can read their own row. No insert/update/delete policies: only the service role writes.
create policy subscriptions_select_own on public.subscriptions for select to authenticated using (user_id = auth.uid());
grant select on public.subscriptions to authenticated;
