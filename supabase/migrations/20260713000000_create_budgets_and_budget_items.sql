-- Baseline budget ledger schema.
-- Idempotent and safe for existing databases.
-- Must run before migrations that ALTER public.budget_items.

create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month text not null,
  beginning_balance numeric not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, month)
);

create table if not exists public.budget_items (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references public.budgets(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  category text not null,
  type text not null check (type in ('income', 'bill', 'expense', 'savings')),
  budget_amount numeric not null default 0,
  actual_amount numeric,
  paid boolean not null default false,
  transaction_date date,
  created_at timestamptz not null default now()
);

create index if not exists budgets_user_id_idx on public.budgets (user_id);
create index if not exists budgets_user_month_idx on public.budgets (user_id, month);
create index if not exists budget_items_budget_id_idx on public.budget_items (budget_id);
create index if not exists budget_items_user_id_idx on public.budget_items (user_id);

alter table public.budgets enable row level security;
alter table public.budget_items enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'budgets'
      and policyname = 'Users can view their own budgets'
  ) then
    create policy "Users can view their own budgets"
    on public.budgets for select to authenticated
    using ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'budgets'
      and policyname = 'Users can create their own budgets'
  ) then
    create policy "Users can create their own budgets"
    on public.budgets for insert to authenticated
    with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'budgets'
      and policyname = 'Users can update their own budgets'
  ) then
    create policy "Users can update their own budgets"
    on public.budgets for update to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'budgets'
      and policyname = 'Users can delete their own budgets'
  ) then
    create policy "Users can delete their own budgets"
    on public.budgets for delete to authenticated
    using ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'budget_items'
      and policyname = 'Users can view their own budget items'
  ) then
    create policy "Users can view their own budget items"
    on public.budget_items for select to authenticated
    using ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'budget_items'
      and policyname = 'Users can create their own budget items'
  ) then
    create policy "Users can create their own budget items"
    on public.budget_items for insert to authenticated
    with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'budget_items'
      and policyname = 'Users can update their own budget items'
  ) then
    create policy "Users can update their own budget items"
    on public.budget_items for update to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'budget_items'
      and policyname = 'Users can delete their own budget items'
  ) then
    create policy "Users can delete their own budget items"
    on public.budget_items for delete to authenticated
    using ((select auth.uid()) = user_id);
  end if;
end;
$$;
