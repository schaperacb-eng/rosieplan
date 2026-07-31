create table if not exists public.savings_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  beginning_balance numeric not null default 0,
  current_balance numeric not null default 0,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

alter table public.budget_items
  add column if not exists savings_account_id uuid references public.savings_accounts(id) on delete set null,
  add column if not exists savings_direction text;

alter table public.savings_accounts enable row level security;

create policy "Users can view their own savings accounts"
on public.savings_accounts
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can create their own savings accounts"
on public.savings_accounts
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update their own savings accounts"
on public.savings_accounts
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can delete their own savings accounts"
on public.savings_accounts
for delete
to authenticated
using ((select auth.uid()) = user_id);
