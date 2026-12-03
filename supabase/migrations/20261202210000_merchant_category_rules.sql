-- Review inbox: remember a merchant's category and mark rows that a rule filled in.
-- Apply this whole file in the Supabase SQL editor after 20261202190000_plaid_account_balances.sql.
-- Access tokens are not touched. category_id already exists on imported_transactions.

create table if not exists public.merchant_category_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  merchant_normalized text not null,
  display_merchant text not null,
  assignment_kind text not null,
  category_id uuid null,
  category_name text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, merchant_normalized)
);

comment on table public.merchant_category_rules is
  'User choice to categorize, ignore, or treat as a transfer for a merchant on future syncs.';

alter table public.merchant_category_rules drop constraint if exists merchant_category_rules_kind_check;
alter table public.merchant_category_rules
  add constraint merchant_category_rules_kind_check
  check (assignment_kind in ('expense', 'income', 'transfer', 'excluded'));

alter table public.merchant_category_rules drop constraint if exists merchant_category_rules_category_check;
alter table public.merchant_category_rules
  add constraint merchant_category_rules_category_check
  check (
    (assignment_kind in ('transfer', 'excluded') and category_id is null)
    or (assignment_kind in ('expense', 'income') and category_id is not null and category_name is not null)
  );

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'categories'
  ) and not exists (
    select 1 from pg_constraint where conname = 'merchant_category_rules_category_id_fkey'
  ) then
    alter table public.merchant_category_rules
      add constraint merchant_category_rules_category_id_fkey
      foreign key (category_id)
      references public.categories (id)
      on delete cascade;
  end if;
exception
  when others then
    raise notice 'Skipping merchant_category_rules_category_id_fkey: %', sqlerrm;
end;
$$;

alter table public.imported_transactions
  add column if not exists merchant_rule_id uuid null,
  add column if not exists auto_assigned boolean not null default false;

comment on column public.imported_transactions.auto_assigned is
  'True when a saved merchant rule filled this row. The user can still change it.';
comment on column public.imported_transactions.merchant_rule_id is
  'Rule that auto-assigned this row, if any.';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'imported_transactions_merchant_rule_id_fkey'
  ) then
    alter table public.imported_transactions
      add constraint imported_transactions_merchant_rule_id_fkey
      foreign key (merchant_rule_id)
      references public.merchant_category_rules (id)
      on delete set null;
  end if;
end;
$$;

create index if not exists merchant_category_rules_user_idx
  on public.merchant_category_rules (user_id);

alter table public.merchant_category_rules enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'merchant_category_rules'
      and policyname = 'Users can view their own merchant rules'
  ) then
    create policy "Users can view their own merchant rules"
    on public.merchant_category_rules for select to authenticated
    using (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'merchant_category_rules'
      and policyname = 'Users can create their own merchant rules'
  ) then
    create policy "Users can create their own merchant rules"
    on public.merchant_category_rules for insert to authenticated
    with check (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'merchant_category_rules'
      and policyname = 'Users can update their own merchant rules'
  ) then
    create policy "Users can update their own merchant rules"
    on public.merchant_category_rules for update to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'merchant_category_rules'
      and policyname = 'Users can delete their own merchant rules'
  ) then
    create policy "Users can delete their own merchant rules"
    on public.merchant_category_rules for delete to authenticated
    using (user_id = (select auth.uid()));
  end if;
end;
$$;

notify pgrst, 'reload schema';
