-- Phase A: financial_accounts (manual + future Plaid-linked accounts).
-- Ownership: user_id is the v1 RLS owner; household_id is reserved (no FK until households ship).
-- Idempotent; does not modify existing RosiePlan tables.

create table if not exists public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  household_id uuid null,
  name text not null,
  account_kind text not null,
  source text not null,
  plaid_item_id uuid null,
  plaid_account_id text null,
  official_name text null,
  mask text null,
  subtype text null,
  iso_currency_code text not null default 'USD',
  is_hidden boolean not null default false,
  linked_savings_account_id uuid null,
  linked_loan_id uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.financial_accounts is
  'User financial accounts (checking, savings, credit card, cash). Plaid links added in later migrations.';
comment on column public.financial_accounts.user_id is
  'Primary owner for v1 RLS. Required even when household_id is set in the future.';
comment on column public.financial_accounts.household_id is
  'Optional shared scope (FK added with households). NULL means personal to user_id only.';

alter table public.financial_accounts drop constraint if exists financial_accounts_account_kind_check;
alter table public.financial_accounts
  add constraint financial_accounts_account_kind_check
  check (account_kind in ('checking', 'savings', 'credit_card', 'cash', 'other'));

alter table public.financial_accounts drop constraint if exists financial_accounts_source_check;
alter table public.financial_accounts
  add constraint financial_accounts_source_check
  check (source in ('manual', 'plaid'));

alter table public.financial_accounts drop constraint if exists financial_accounts_source_plaid_fields_check;
alter table public.financial_accounts
  add constraint financial_accounts_source_plaid_fields_check
  check (
    (source = 'manual' and plaid_item_id is null and plaid_account_id is null)
    or (source = 'plaid' and plaid_item_id is not null and plaid_account_id is not null)
  );

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'savings_accounts'
  ) and not exists (
    select 1 from pg_constraint where conname = 'financial_accounts_linked_savings_account_id_fkey'
  ) then
    alter table public.financial_accounts
      add constraint financial_accounts_linked_savings_account_id_fkey
      foreign key (linked_savings_account_id)
      references public.savings_accounts (id)
      on delete set null;
  end if;
exception
  when others then
    raise notice 'Skipping financial_accounts_linked_savings_account_id_fkey: %', sqlerrm;
end;
$$;

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'loans'
  ) and not exists (
    select 1 from pg_constraint where conname = 'financial_accounts_linked_loan_id_fkey'
  ) then
    alter table public.financial_accounts
      add constraint financial_accounts_linked_loan_id_fkey
      foreign key (linked_loan_id)
      references public.loans (id)
      on delete set null;
  end if;
exception
  when others then
    raise notice 'Skipping financial_accounts_linked_loan_id_fkey: %', sqlerrm;
end;
$$;

create unique index if not exists financial_accounts_plaid_account_uidx
  on public.financial_accounts (plaid_item_id, plaid_account_id)
  where plaid_account_id is not null;

create index if not exists financial_accounts_user_id_idx
  on public.financial_accounts (user_id);

create index if not exists financial_accounts_plaid_item_id_idx
  on public.financial_accounts (plaid_item_id)
  where plaid_item_id is not null;

create index if not exists financial_accounts_household_id_idx
  on public.financial_accounts (household_id)
  where household_id is not null;

alter table public.financial_accounts enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'financial_accounts'
      and policyname = 'Users can view their own financial accounts'
  ) then
    create policy "Users can view their own financial accounts"
    on public.financial_accounts for select to authenticated
    using (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'financial_accounts'
      and policyname = 'Users can create their own financial accounts'
  ) then
    create policy "Users can create their own financial accounts"
    on public.financial_accounts for insert to authenticated
    with check (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'financial_accounts'
      and policyname = 'Users can update their own financial accounts'
  ) then
    create policy "Users can update their own financial accounts"
    on public.financial_accounts for update to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'financial_accounts'
      and policyname = 'Users can delete their own financial accounts'
  ) then
    create policy "Users can delete their own financial accounts"
    on public.financial_accounts for delete to authenticated
    using (user_id = (select auth.uid()));
  end if;
end;
$$;
