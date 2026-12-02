-- Spending Plan settings (cycle budgets and pace flags).
-- Spending amounts come from public.budget_items at read time — not duplicated here.
-- Idempotent; safe on existing databases.

create table if not exists public.spending_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  cycle_frequency text not null check (
    cycle_frequency in (
      'weekly',
      'every_2_weeks',
      'twice_monthly',
      'monthly',
      'custom'
    )
  ),
  current_cycle_start date not null,
  current_cycle_end date not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint spending_plans_cycle_dates_valid
    check (current_cycle_end >= current_cycle_start)
);

create table if not exists public.spending_plan_categories (
  id uuid primary key default gen_random_uuid(),
  spending_plan_id uuid not null references public.spending_plans(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  category_name text not null,
  cycle_budget_amount numeric(14, 2) not null default 0
    check (cycle_budget_amount >= 0),
  included_in_daily_pace boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists spending_plans_user_id_idx on public.spending_plans (user_id);
create index if not exists spending_plans_user_active_idx
  on public.spending_plans (user_id, active);

create index if not exists spending_plan_categories_plan_id_idx
  on public.spending_plan_categories (spending_plan_id);
create index if not exists spending_plan_categories_user_id_idx
  on public.spending_plan_categories (user_id);

create index if not exists budget_items_user_transaction_date_idx
  on public.budget_items (user_id, transaction_date);

alter table public.spending_plans enable row level security;
alter table public.spending_plan_categories enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'spending_plans'
      and policyname = 'Users can view their own spending plans'
  ) then
    create policy "Users can view their own spending plans"
    on public.spending_plans for select to authenticated
    using ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'spending_plans'
      and policyname = 'Users can create their own spending plans'
  ) then
    create policy "Users can create their own spending plans"
    on public.spending_plans for insert to authenticated
    with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'spending_plans'
      and policyname = 'Users can update their own spending plans'
  ) then
    create policy "Users can update their own spending plans"
    on public.spending_plans for update to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'spending_plans'
      and policyname = 'Users can delete their own spending plans'
  ) then
    create policy "Users can delete their own spending plans"
    on public.spending_plans for delete to authenticated
    using ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'spending_plan_categories'
      and policyname = 'Users can view their own spending plan categories'
  ) then
    create policy "Users can view their own spending plan categories"
    on public.spending_plan_categories for select to authenticated
    using ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'spending_plan_categories'
      and policyname = 'Users can create their own spending plan categories'
  ) then
    create policy "Users can create their own spending plan categories"
    on public.spending_plan_categories for insert to authenticated
    with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'spending_plan_categories'
      and policyname = 'Users can update their own spending plan categories'
  ) then
    create policy "Users can update their own spending plan categories"
    on public.spending_plan_categories for update to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'spending_plan_categories'
      and policyname = 'Users can delete their own spending plan categories'
  ) then
    create policy "Users can delete their own spending plan categories"
    on public.spending_plan_categories for delete to authenticated
    using ((select auth.uid()) = user_id);
  end if;
end;
$$;

notify pgrst, 'reload schema';
