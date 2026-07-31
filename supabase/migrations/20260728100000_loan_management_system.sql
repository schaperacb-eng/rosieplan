-- Reusable updated_at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Extend loans table for debt planning
alter table public.loans
  add column if not exists annual_interest_rate numeric(8,5),
  add column if not exists regular_payment numeric(14,2),
  add column if not exists payment_frequency text not null default 'monthly',
  add column if not exists first_payment_date date,
  add column if not exists term_months integer,
  add column if not exists due_day integer,
  add column if not exists status text not null default 'active',
  add column if not exists planned_extra_payment numeric(14,2) not null default 0;

update public.loans
set
  annual_interest_rate = coalesce(annual_interest_rate, interest_rate, 0),
  regular_payment = coalesce(regular_payment, monthly_payment, 0),
  first_payment_date = coalesce(first_payment_date, next_payment_date),
  status = coalesce(nullif(status, ''), 'active')
where annual_interest_rate is null
   or regular_payment is null
   or status is null;

alter table public.loans
  alter column annual_interest_rate set default 0,
  alter column regular_payment set default 0;

alter table public.loans
  drop constraint if exists loans_payment_frequency_check;

alter table public.loans
  add constraint loans_payment_frequency_check
  check (payment_frequency in ('monthly', 'biweekly', 'weekly'));

alter table public.loans
  drop constraint if exists loans_status_check;

alter table public.loans
  add constraint loans_status_check
  check (status in ('active', 'paid_off', 'archived'));

alter table public.loans
  drop constraint if exists loans_balances_non_negative;

alter table public.loans
  add constraint loans_balances_non_negative
  check (original_balance >= 0 and current_balance >= 0);

alter table public.loans
  drop constraint if exists loans_annual_interest_rate_non_negative;

alter table public.loans
  add constraint loans_annual_interest_rate_non_negative
  check (annual_interest_rate >= 0);

alter table public.loans
  drop constraint if exists loans_regular_payment_non_negative;

alter table public.loans
  add constraint loans_regular_payment_non_negative
  check (regular_payment >= 0);

alter table public.loans
  drop constraint if exists loans_due_day_range;

alter table public.loans
  add constraint loans_due_day_range
  check (due_day is null or (due_day >= 1 and due_day <= 31));

alter table public.loans
  drop constraint if exists loans_planned_extra_payment_non_negative;

alter table public.loans
  add constraint loans_planned_extra_payment_non_negative
  check (planned_extra_payment >= 0);

drop trigger if exists loans_set_updated_at on public.loans;
create trigger loans_set_updated_at
before update on public.loans
for each row execute function public.set_updated_at();

-- Loan payments
create table if not exists public.loan_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  loan_id uuid not null references public.loans(id) on delete cascade,
  budget_item_id uuid references public.budget_items(id) on delete set null,
  payment_date date not null,
  total_payment numeric(14,2) not null default 0,
  principal_amount numeric(14,2) not null default 0,
  interest_amount numeric(14,2) not null default 0,
  extra_principal numeric(14,2) not null default 0,
  beginning_balance numeric(14,2) not null default 0,
  ending_balance numeric(14,2) not null default 0,
  payment_number integer,
  source text not null default 'budget',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint loan_payments_source_check
    check (source in ('budget', 'manual', 'adjustment', 'opening_history')),
  constraint loan_payments_amounts_non_negative
    check (
      total_payment >= 0
      and principal_amount >= 0
      and interest_amount >= 0
      and extra_principal >= 0
      and beginning_balance >= 0
      and ending_balance >= 0
    )
);

create unique index if not exists loan_payments_budget_item_id_unique
  on public.loan_payments (budget_item_id)
  where budget_item_id is not null;

alter table public.loan_payments enable row level security;

create policy "Users can view their own loan payments"
on public.loan_payments for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can create their own loan payments"
on public.loan_payments for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update their own loan payments"
on public.loan_payments for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can delete their own loan payments"
on public.loan_payments for delete to authenticated
using ((select auth.uid()) = user_id);

drop trigger if exists loan_payments_set_updated_at on public.loan_payments;
create trigger loan_payments_set_updated_at
before update on public.loan_payments
for each row execute function public.set_updated_at();

-- Loan adjustments
create table if not exists public.loan_adjustments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  loan_id uuid not null references public.loans(id) on delete cascade,
  adjustment_date date not null,
  adjustment_amount numeric(14,2) not null,
  adjustment_type text not null,
  description text,
  created_at timestamptz not null default now(),
  constraint loan_adjustments_type_check
    check (adjustment_type in ('increase_balance', 'decrease_balance', 'correction'))
);

alter table public.loan_adjustments enable row level security;

create policy "Users can view their own loan adjustments"
on public.loan_adjustments for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can create their own loan adjustments"
on public.loan_adjustments for insert to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update their own loan adjustments"
on public.loan_adjustments for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can delete their own loan adjustments"
on public.loan_adjustments for delete to authenticated
using ((select auth.uid()) = user_id);

-- Budget item loan columns
alter table public.budget_items
  add column if not exists loan_id uuid references public.loans(id) on delete set null,
  add column if not exists loan_payment_type text,
  add column if not exists principal_override numeric(14,2),
  add column if not exists interest_override numeric(14,2),
  add column if not exists extra_principal_amount numeric(14,2) not null default 0,
  add column if not exists loan_payment_processed boolean not null default false;

alter table public.budget_items
  drop constraint if exists budget_items_loan_payment_type_check;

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

alter table public.budget_items
  drop constraint if exists budget_items_extra_principal_non_negative;

alter table public.budget_items
  add constraint budget_items_extra_principal_non_negative
  check (extra_principal_amount >= 0);
