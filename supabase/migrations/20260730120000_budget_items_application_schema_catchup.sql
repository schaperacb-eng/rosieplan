-- Align public.budget_items with all columns, constraints, indexes, and RLS
-- expected by the RosiePlan application. Idempotent; safe on databases that
-- already have the full schema (e.g. after prior loan/savings migrations).
-- Live Supabase audit (PostgREST column probe): missing loan_payment_type,
-- principal_override, interest_override, loan_payment_processed.

-- ---------------------------------------------------------------------------
-- Core table (no-op when table already exists)
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- Savings transfer columns (app: savings actions, buildBudgetItemPayload)
-- ---------------------------------------------------------------------------
alter table public.budget_items
  add column if not exists savings_account_id uuid,
  add column if not exists savings_direction text;

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'savings_accounts'
  ) and not exists (
    select 1 from pg_constraint where conname = 'budget_items_savings_account_id_fkey'
  ) then
    alter table public.budget_items
      add constraint budget_items_savings_account_id_fkey
      foreign key (savings_account_id)
      references public.savings_accounts(id)
      on delete set null;
  end if;
exception
  when others then
    raise notice 'Skipping budget_items_savings_account_id_fkey: %', sqlerrm;
end;
$$;

-- ---------------------------------------------------------------------------
-- Loan payment linking columns (app: dashboard actions, loan payment processing)
-- ---------------------------------------------------------------------------
alter table public.budget_items
  add column if not exists loan_id uuid,
  add column if not exists loan_payment_type text,
  add column if not exists principal_override numeric(14, 2),
  add column if not exists interest_override numeric(14, 2),
  add column if not exists extra_principal_amount numeric(14, 2),
  add column if not exists loan_payment_processed boolean;

update public.budget_items
set
  extra_principal_amount = coalesce(extra_principal_amount, 0),
  loan_payment_processed = coalesce(loan_payment_processed, false)
where extra_principal_amount is null
   or loan_payment_processed is null;

alter table public.budget_items
  alter column extra_principal_amount set default 0,
  alter column loan_payment_processed set default false;

do $$
begin
  if not exists (select 1 from public.budget_items where extra_principal_amount is null) then
    alter table public.budget_items alter column extra_principal_amount set not null;
  end if;
  if not exists (select 1 from public.budget_items where loan_payment_processed is null) then
    alter table public.budget_items alter column loan_payment_processed set not null;
  end if;
exception
  when others then
    raise notice 'Skipping NOT NULL enforcement on budget_items loan columns: %', sqlerrm;
end;
$$;

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'loans'
  ) and not exists (
    select 1 from pg_constraint where conname = 'budget_items_loan_id_fkey'
  ) then
    alter table public.budget_items
      add constraint budget_items_loan_id_fkey
      foreign key (loan_id)
      references public.loans(id)
      on delete set null;
  end if;
exception
  when others then
    raise notice 'Skipping budget_items_loan_id_fkey: %', sqlerrm;
end;
$$;

alter table public.budget_items drop constraint if exists budget_items_loan_payment_type_check;
alter table public.budget_items
  add constraint budget_items_loan_payment_type_check
  check (
    loan_payment_type is null
    or loan_payment_type in (
      'regular_payment',
      'extra_principal',
      'principal_and_interest',
      'manual_split'
    )
  );

alter table public.budget_items drop constraint if exists budget_items_extra_principal_non_negative;
alter table public.budget_items
  add constraint budget_items_extra_principal_non_negative
  check (extra_principal_amount >= 0);

-- ---------------------------------------------------------------------------
-- Indexes used by app queries (budget_id, user_id, loan_id, savings_account_id)
-- ---------------------------------------------------------------------------
create index if not exists budget_items_budget_id_idx on public.budget_items (budget_id);
create index if not exists budget_items_user_id_idx on public.budget_items (user_id);
create index if not exists budget_items_loan_id_idx on public.budget_items (loan_id);
create index if not exists budget_items_savings_account_id_idx
  on public.budget_items (savings_account_id);

-- ---------------------------------------------------------------------------
-- Row Level Security (user-owned ledger rows)
-- ---------------------------------------------------------------------------
alter table public.budget_items enable row level security;

do $$
begin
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

notify pgrst, 'reload schema';
