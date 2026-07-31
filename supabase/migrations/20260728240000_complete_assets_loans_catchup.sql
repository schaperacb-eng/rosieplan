-- =============================================================================
-- RosiePlan COMPLETE Assets + Loans catch-up migration
-- Safe to run multiple times. Preserves all existing data.
-- Does NOT drop or recreate existing tables.
--
-- Audited against current application queries for:
--   /dashboard/assets, /dashboard/assets/[assetId]
--   /dashboard/loans, /dashboard/loans/[loanId]
--   related server actions and budget/print integrations
--
-- NOTE: The application uses assets.current_value (not estimated_value).
--       This migration ensures current_value exists and is non-negative.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Shared helpers (not RPC — used by triggers only)
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.validate_asset_loan_ownership()
returns trigger
language plpgsql
as $$
begin
  if not exists (
    select 1 from public.assets
    where id = new.asset_id and user_id = new.user_id
  ) then
    raise exception 'Asset not found or access denied.';
  end if;

  if not exists (
    select 1 from public.loans
    where id = new.loan_id and user_id = new.user_id
  ) then
    raise exception 'Loan not found or access denied.';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- assets (base + extensions)
-- ---------------------------------------------------------------------------
create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  asset_type text not null,
  current_value numeric not null default 0,
  purchase_price numeric,
  purchase_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.assets
  add column if not exists user_id uuid,
  add column if not exists name text,
  add column if not exists asset_type text,
  add column if not exists current_value numeric,
  add column if not exists purchase_price numeric,
  add column if not exists purchase_date date,
  add column if not exists notes text,
  add column if not exists status text,
  add column if not exists loan_id uuid,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

update public.assets
set
  current_value = coalesce(current_value, 0),
  status = coalesce(nullif(status, ''), 'active')
where current_value is null or status is null;

alter table public.assets
  alter column current_value set default 0,
  alter column status set default 'active',
  alter column created_at set default now(),
  alter column updated_at set default now();

do $$
begin
  if not exists (select 1 from public.assets where current_value is null) then
    alter table public.assets alter column current_value set not null;
  end if;
  if not exists (select 1 from public.assets where status is null) then
    alter table public.assets alter column status set not null;
  end if;
exception when others then
  raise notice 'Skipping NOT NULL enforcement on assets: %', sqlerrm;
end;
$$;

alter table public.assets drop constraint if exists assets_status_check;
alter table public.assets
  add constraint assets_status_check
  check (status in ('active', 'sold', 'archived'));

alter table public.assets drop constraint if exists assets_current_value_non_negative;
alter table public.assets
  add constraint assets_current_value_non_negative
  check (current_value >= 0);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'assets_loan_id_fkey') then
    alter table public.assets
      add constraint assets_loan_id_fkey
      foreign key (loan_id) references public.loans(id) on delete set null;
  end if;
exception when others then
  raise notice 'Skipping assets.loan_id FK (loans table may not exist yet): %', sqlerrm;
end;
$$;

alter table public.assets enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'assets' and policyname = 'Users can view their own assets') then
    create policy "Users can view their own assets" on public.assets for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'assets' and policyname = 'Users can create their own assets') then
    create policy "Users can create their own assets" on public.assets for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'assets' and policyname = 'Users can update their own assets') then
    create policy "Users can update their own assets" on public.assets for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'assets' and policyname = 'Users can delete their own assets') then
    create policy "Users can delete their own assets" on public.assets for delete to authenticated using ((select auth.uid()) = user_id);
  end if;
end;
$$;

drop trigger if exists assets_set_updated_at on public.assets;
create trigger assets_set_updated_at
before update on public.assets
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- loans (base + extensions)
-- ---------------------------------------------------------------------------
create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  asset_id uuid references public.assets(id) on delete set null,
  name text not null,
  loan_type text not null,
  lender text,
  original_balance numeric not null default 0,
  current_balance numeric not null default 0,
  interest_rate numeric,
  monthly_payment numeric,
  start_date date,
  payoff_date date,
  next_payment_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.loans
  add column if not exists user_id uuid,
  add column if not exists asset_id uuid,
  add column if not exists name text,
  add column if not exists loan_type text,
  add column if not exists lender text,
  add column if not exists original_balance numeric,
  add column if not exists current_balance numeric,
  add column if not exists interest_rate numeric,
  add column if not exists monthly_payment numeric,
  add column if not exists start_date date,
  add column if not exists payoff_date date,
  add column if not exists next_payment_date date,
  add column if not exists notes text,
  add column if not exists annual_interest_rate numeric(8, 5),
  add column if not exists regular_payment numeric(14, 2),
  add column if not exists payment_frequency text,
  add column if not exists first_payment_date date,
  add column if not exists term_months integer,
  add column if not exists due_day integer,
  add column if not exists status text,
  add column if not exists planned_extra_payment numeric(14, 2),
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

update public.loans
set
  original_balance = coalesce(original_balance, 0),
  current_balance = coalesce(current_balance, 0),
  annual_interest_rate = coalesce(annual_interest_rate, interest_rate, 0),
  regular_payment = coalesce(regular_payment, monthly_payment, 0),
  payment_frequency = coalesce(nullif(payment_frequency, ''), 'monthly'),
  first_payment_date = coalesce(first_payment_date, next_payment_date),
  status = coalesce(nullif(status, ''), 'active'),
  planned_extra_payment = coalesce(planned_extra_payment, 0)
where original_balance is null
   or current_balance is null
   or annual_interest_rate is null
   or regular_payment is null
   or payment_frequency is null
   or status is null
   or planned_extra_payment is null;

alter table public.loans
  alter column original_balance set default 0,
  alter column current_balance set default 0,
  alter column annual_interest_rate set default 0,
  alter column regular_payment set default 0,
  alter column payment_frequency set default 'monthly',
  alter column status set default 'active',
  alter column planned_extra_payment set default 0,
  alter column created_at set default now(),
  alter column updated_at set default now();

do $$
begin
  if not exists (select 1 from public.loans where original_balance is null) then
    alter table public.loans alter column original_balance set not null;
  end if;
  if not exists (select 1 from public.loans where current_balance is null) then
    alter table public.loans alter column current_balance set not null;
  end if;
  if not exists (select 1 from public.loans where annual_interest_rate is null) then
    alter table public.loans alter column annual_interest_rate set not null;
  end if;
  if not exists (select 1 from public.loans where regular_payment is null) then
    alter table public.loans alter column regular_payment set not null;
  end if;
  if not exists (select 1 from public.loans where payment_frequency is null) then
    alter table public.loans alter column payment_frequency set not null;
  end if;
  if not exists (select 1 from public.loans where status is null) then
    alter table public.loans alter column status set not null;
  end if;
  if not exists (select 1 from public.loans where planned_extra_payment is null) then
    alter table public.loans alter column planned_extra_payment set not null;
  end if;
exception when others then
  raise notice 'Skipping NOT NULL enforcement on loans: %', sqlerrm;
end;
$$;

alter table public.loans drop constraint if exists loans_payment_frequency_check;
alter table public.loans add constraint loans_payment_frequency_check check (payment_frequency in ('monthly', 'biweekly', 'weekly'));

alter table public.loans drop constraint if exists loans_status_check;
alter table public.loans add constraint loans_status_check check (status in ('active', 'paid_off', 'archived'));

alter table public.loans drop constraint if exists loans_balances_non_negative;
alter table public.loans add constraint loans_balances_non_negative check (original_balance >= 0 and current_balance >= 0);

alter table public.loans drop constraint if exists loans_annual_interest_rate_non_negative;
alter table public.loans add constraint loans_annual_interest_rate_non_negative check (annual_interest_rate >= 0);

alter table public.loans drop constraint if exists loans_regular_payment_non_negative;
alter table public.loans add constraint loans_regular_payment_non_negative check (regular_payment >= 0);

alter table public.loans drop constraint if exists loans_due_day_range;
alter table public.loans add constraint loans_due_day_range check (due_day is null or (due_day >= 1 and due_day <= 31));

alter table public.loans drop constraint if exists loans_planned_extra_payment_non_negative;
alter table public.loans add constraint loans_planned_extra_payment_non_negative check (planned_extra_payment >= 0);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'loans_asset_id_fkey') then
    alter table public.loans add constraint loans_asset_id_fkey foreign key (asset_id) references public.assets(id) on delete set null;
  end if;
exception when others then null;
end;
$$;

alter table public.loans enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'loans' and policyname = 'Users can view their own loans') then
    create policy "Users can view their own loans" on public.loans for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'loans' and policyname = 'Users can create their own loans') then
    create policy "Users can create their own loans" on public.loans for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'loans' and policyname = 'Users can update their own loans') then
    create policy "Users can update their own loans" on public.loans for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'loans' and policyname = 'Users can delete their own loans') then
    create policy "Users can delete their own loans" on public.loans for delete to authenticated using ((select auth.uid()) = user_id);
  end if;
end;
$$;

drop trigger if exists loans_set_updated_at on public.loans;
create trigger loans_set_updated_at
before update on public.loans
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- asset_loans (many-to-many)
-- ---------------------------------------------------------------------------
create table if not exists public.asset_loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  asset_id uuid not null references public.assets(id) on delete cascade,
  loan_id uuid not null references public.loans(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (asset_id, loan_id)
);

alter table public.asset_loans
  add column if not exists user_id uuid,
  add column if not exists asset_id uuid,
  add column if not exists loan_id uuid,
  add column if not exists created_at timestamptz;

alter table public.asset_loans alter column created_at set default now();

create index if not exists asset_loans_user_id_idx on public.asset_loans (user_id);
create index if not exists asset_loans_asset_id_idx on public.asset_loans (asset_id);
create index if not exists asset_loans_loan_id_idx on public.asset_loans (loan_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'asset_loans_user_id_fkey') then
    alter table public.asset_loans add constraint asset_loans_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'asset_loans_asset_id_fkey') then
    alter table public.asset_loans add constraint asset_loans_asset_id_fkey foreign key (asset_id) references public.assets(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'asset_loans_loan_id_fkey') then
    alter table public.asset_loans add constraint asset_loans_loan_id_fkey foreign key (loan_id) references public.loans(id) on delete cascade;
  end if;
end;
$$;

drop trigger if exists asset_loans_validate_ownership on public.asset_loans;
create trigger asset_loans_validate_ownership
before insert or update on public.asset_loans
for each row execute function public.validate_asset_loan_ownership();

do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'assets' and column_name = 'loan_id') then
    insert into public.asset_loans (user_id, asset_id, loan_id)
    select a.user_id, a.id, a.loan_id
    from public.assets a
    where a.loan_id is not null
      and exists (select 1 from public.loans l where l.id = a.loan_id and l.user_id = a.user_id)
    on conflict (asset_id, loan_id) do nothing;
  end if;
end;
$$;

do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'loans' and column_name = 'asset_id') then
    insert into public.asset_loans (user_id, asset_id, loan_id)
    select l.user_id, l.asset_id, l.id
    from public.loans l
    where l.asset_id is not null
      and exists (select 1 from public.assets a where a.id = l.asset_id and a.user_id = l.user_id)
    on conflict (asset_id, loan_id) do nothing;
  end if;
end;
$$;

alter table public.asset_loans enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asset_loans' and policyname = 'Users can view their own asset loans') then
    create policy "Users can view their own asset loans" on public.asset_loans for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asset_loans' and policyname = 'Users can create their own asset loans') then
    create policy "Users can create their own asset loans" on public.asset_loans for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asset_loans' and policyname = 'Users can update their own asset loans') then
    create policy "Users can update their own asset loans" on public.asset_loans for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'asset_loans' and policyname = 'Users can delete their own asset loans') then
    create policy "Users can delete their own asset loans" on public.asset_loans for delete to authenticated using ((select auth.uid()) = user_id);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- loan_payments
-- ---------------------------------------------------------------------------
create table if not exists public.loan_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  loan_id uuid not null references public.loans(id) on delete cascade,
  budget_item_id uuid,
  payment_date date not null,
  total_payment numeric(14, 2) not null default 0,
  principal_amount numeric(14, 2) not null default 0,
  interest_amount numeric(14, 2) not null default 0,
  extra_principal numeric(14, 2) not null default 0,
  beginning_balance numeric(14, 2) not null default 0,
  ending_balance numeric(14, 2) not null default 0,
  payment_number integer,
  source text not null default 'budget',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.loan_payments
  add column if not exists user_id uuid,
  add column if not exists loan_id uuid,
  add column if not exists budget_item_id uuid,
  add column if not exists payment_date date,
  add column if not exists total_payment numeric(14, 2),
  add column if not exists principal_amount numeric(14, 2),
  add column if not exists interest_amount numeric(14, 2),
  add column if not exists extra_principal numeric(14, 2),
  add column if not exists beginning_balance numeric(14, 2),
  add column if not exists ending_balance numeric(14, 2),
  add column if not exists payment_number integer,
  add column if not exists source text,
  add column if not exists notes text,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

update public.loan_payments
set
  total_payment = coalesce(total_payment, 0),
  principal_amount = coalesce(principal_amount, 0),
  interest_amount = coalesce(interest_amount, 0),
  extra_principal = coalesce(extra_principal, 0),
  beginning_balance = coalesce(beginning_balance, 0),
  ending_balance = coalesce(ending_balance, 0),
  source = coalesce(nullif(source, ''), 'budget')
where total_payment is null or principal_amount is null or interest_amount is null
   or extra_principal is null or beginning_balance is null or ending_balance is null or source is null;

alter table public.loan_payments
  alter column total_payment set default 0,
  alter column principal_amount set default 0,
  alter column interest_amount set default 0,
  alter column extra_principal set default 0,
  alter column beginning_balance set default 0,
  alter column ending_balance set default 0,
  alter column source set default 'budget',
  alter column created_at set default now(),
  alter column updated_at set default now();

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'loan_payments_user_id_fkey') then
    alter table public.loan_payments add constraint loan_payments_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'loan_payments_loan_id_fkey') then
    alter table public.loan_payments add constraint loan_payments_loan_id_fkey foreign key (loan_id) references public.loans(id) on delete cascade;
  end if;
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'budget_items')
     and not exists (select 1 from pg_constraint where conname = 'loan_payments_budget_item_id_fkey') then
    alter table public.loan_payments add constraint loan_payments_budget_item_id_fkey foreign key (budget_item_id) references public.budget_items(id) on delete set null;
  end if;
end;
$$;

alter table public.loan_payments drop constraint if exists loan_payments_source_check;
alter table public.loan_payments add constraint loan_payments_source_check check (source in ('budget', 'manual', 'adjustment', 'opening_history'));

alter table public.loan_payments drop constraint if exists loan_payments_amounts_non_negative;
alter table public.loan_payments add constraint loan_payments_amounts_non_negative check (
  total_payment >= 0 and principal_amount >= 0 and interest_amount >= 0
  and extra_principal >= 0 and beginning_balance >= 0 and ending_balance >= 0
);

create unique index if not exists loan_payments_budget_item_id_unique
  on public.loan_payments (budget_item_id) where budget_item_id is not null;

create index if not exists loan_payments_user_id_idx on public.loan_payments (user_id);
create index if not exists loan_payments_loan_id_idx on public.loan_payments (loan_id);
create index if not exists loan_payments_payment_date_idx on public.loan_payments (payment_date);

alter table public.loan_payments enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'loan_payments' and policyname = 'Users can view their own loan payments') then
    create policy "Users can view their own loan payments" on public.loan_payments for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'loan_payments' and policyname = 'Users can create their own loan payments') then
    create policy "Users can create their own loan payments" on public.loan_payments for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'loan_payments' and policyname = 'Users can update their own loan payments') then
    create policy "Users can update their own loan payments" on public.loan_payments for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'loan_payments' and policyname = 'Users can delete their own loan payments') then
    create policy "Users can delete their own loan payments" on public.loan_payments for delete to authenticated using ((select auth.uid()) = user_id);
  end if;
end;
$$;

drop trigger if exists loan_payments_set_updated_at on public.loan_payments;
create trigger loan_payments_set_updated_at
before update on public.loan_payments
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- loan_adjustments
-- ---------------------------------------------------------------------------
create table if not exists public.loan_adjustments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  loan_id uuid not null references public.loans(id) on delete cascade,
  adjustment_date date not null,
  adjustment_amount numeric(14, 2) not null,
  adjustment_type text not null,
  description text,
  created_at timestamptz not null default now()
);

alter table public.loan_adjustments
  add column if not exists user_id uuid,
  add column if not exists loan_id uuid,
  add column if not exists adjustment_date date,
  add column if not exists adjustment_amount numeric(14, 2),
  add column if not exists adjustment_type text,
  add column if not exists description text,
  add column if not exists created_at timestamptz;

alter table public.loan_adjustments alter column created_at set default now();

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'loan_adjustments_user_id_fkey') then
    alter table public.loan_adjustments add constraint loan_adjustments_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'loan_adjustments_loan_id_fkey') then
    alter table public.loan_adjustments add constraint loan_adjustments_loan_id_fkey foreign key (loan_id) references public.loans(id) on delete cascade;
  end if;
end;
$$;

alter table public.loan_adjustments drop constraint if exists loan_adjustments_type_check;
alter table public.loan_adjustments add constraint loan_adjustments_type_check check (adjustment_type in ('increase_balance', 'decrease_balance', 'correction'));

create index if not exists loan_adjustments_user_id_idx on public.loan_adjustments (user_id);
create index if not exists loan_adjustments_loan_id_idx on public.loan_adjustments (loan_id);

alter table public.loan_adjustments enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'loan_adjustments' and policyname = 'Users can view their own loan adjustments') then
    create policy "Users can view their own loan adjustments" on public.loan_adjustments for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'loan_adjustments' and policyname = 'Users can create their own loan adjustments') then
    create policy "Users can create their own loan adjustments" on public.loan_adjustments for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'loan_adjustments' and policyname = 'Users can update their own loan adjustments') then
    create policy "Users can update their own loan adjustments" on public.loan_adjustments for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'loan_adjustments' and policyname = 'Users can delete their own loan adjustments') then
    create policy "Users can delete their own loan adjustments" on public.loan_adjustments for delete to authenticated using ((select auth.uid()) = user_id);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- budget_items: loan payment linking (used by loan payment processing)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'budget_items') then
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
    where extra_principal_amount is null or loan_payment_processed is null;

    alter table public.budget_items
      alter column extra_principal_amount set default 0,
      alter column loan_payment_processed set default false;

    if not exists (select 1 from public.budget_items where extra_principal_amount is null) then
      alter table public.budget_items alter column extra_principal_amount set not null;
    end if;
    if not exists (select 1 from public.budget_items where loan_payment_processed is null) then
      alter table public.budget_items alter column loan_payment_processed set not null;
    end if;

    if not exists (select 1 from pg_constraint where conname = 'budget_items_loan_id_fkey') then
      alter table public.budget_items add constraint budget_items_loan_id_fkey foreign key (loan_id) references public.loans(id) on delete set null;
    end if;

    alter table public.budget_items drop constraint if exists budget_items_loan_payment_type_check;
    alter table public.budget_items add constraint budget_items_loan_payment_type_check check (
      loan_payment_type is null or loan_payment_type in ('regular_payment', 'extra_principal', 'principal_and_interest', 'manual_split')
    );

    alter table public.budget_items drop constraint if exists budget_items_extra_principal_non_negative;
    alter table public.budget_items add constraint budget_items_extra_principal_non_negative check (extra_principal_amount >= 0);
  end if;
exception when others then
  raise notice 'Skipping budget_items loan columns: %', sqlerrm;
end;
$$;

-- ---------------------------------------------------------------------------
-- Re-attempt assets.loan_id FK now that loans exists
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'assets_loan_id_fkey') then
    alter table public.assets add constraint assets_loan_id_fkey foreign key (loan_id) references public.loans(id) on delete set null;
  end if;
exception when others then
  raise notice 'assets.loan_id FK still skipped: %', sqlerrm;
end;
$$;
