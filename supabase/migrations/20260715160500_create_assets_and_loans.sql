create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  asset_type text not null,
  current_value numeric not null default 0,
  purchase_price numeric,
  purchase_date date,
  notes text,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  asset_id uuid references public.assets(id) on delete set null,
  name text not null,
  loan_type text not null,
  lender text,
  original_balance numeric not null,
  current_balance numeric not null,
  interest_rate numeric,
  monthly_payment numeric,
  start_date date,
  payoff_date date,
  next_payment_date date,
  notes text,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

alter table public.assets enable row level security;
alter table public.loans enable row level security;

create policy "Users can view their own assets"
on public.assets
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can create their own assets"
on public.assets
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update their own assets"
on public.assets
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can delete their own assets"
on public.assets
for delete
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can view their own loans"
on public.loans
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can create their own loans"
on public.loans
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update their own loans"
on public.loans
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can delete their own loans"
on public.loans
for delete
to authenticated
using ((select auth.uid()) = user_id);
