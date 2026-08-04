-- Phase A: imported bank transactions (provider + review + ledger disposition).
-- Amount sign: positive = outflow/spend, negative = inflow/income (RosiePlan canonical).
-- v1: permanent ledger outcomes (match/commit) require provider_lifecycle = posted.
-- Pending rows may be categorized; commit/match to budget_items is posted-only (CHECK below).

create table if not exists public.imported_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  household_id uuid null,
  financial_account_id uuid not null references public.financial_accounts (id) on delete cascade,
  provider text not null default 'plaid',
  external_transaction_id text not null,
  provider_pending_transaction_id text null,
  supersedes_imported_transaction_id uuid null,
  superseded_by_imported_transaction_id uuid null,
  amount numeric(14, 2) not null,
  iso_currency_code text not null default 'USD',
  transaction_date date not null,
  authorized_date date null,
  merchant_name text null,
  original_description text not null,
  provider_lifecycle text not null default 'posted',
  removal_reason text null,
  provider_personal_finance_category jsonb null,
  category_id uuid null,
  suggested_category_id uuid null,
  review_status text not null default 'unreviewed',
  ledger_disposition text not null default 'none',
  matched_budget_item_id uuid null,
  matched_at timestamptz null,
  matched_by_user_id uuid null references auth.users (id) on delete set null,
  match_method text null,
  transfer_pair_id uuid null,
  imported_at timestamptz not null default now(),
  last_provider_modified_at timestamptz null,
  reviewed_at timestamptz null,
  reviewed_by_user_id uuid null references auth.users (id) on delete set null,
  needs_review boolean not null default false,
  committed_provider_amount numeric(14, 2) null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.imported_transactions is
  'Bank/provider transactions. Does not change budget_items until review commit or match.';
comment on column public.imported_transactions.amount is
  'Signed RosiePlan cash impact: positive=outflow/spend, negative=inflow/income.';
comment on column public.imported_transactions.provider_lifecycle is
  'Provider state: pending, posted, removed (separate from review_status).';
comment on column public.imported_transactions.review_status is
  'User workflow: unreviewed, categorized, matched, split, unmatched_transfer, transfer, excluded, committed.';
comment on column public.imported_transactions.ledger_disposition is
  'Terminal accounting outcome: none, matched, committed_single, committed_split, unmatched_transfer, transfer, excluded.';
comment on column public.imported_transactions.match_method is
  'manual, suggested, or automatic when matched_budget_item_id is set (v1 UI: manual only).';
comment on column public.imported_transactions.needs_review is
  'Set when provider amount changes after ledger commit/match; never silently alter budget_items.';
comment on column public.imported_transactions.committed_provider_amount is
  'Provider amount at commit/match time for post-commit change detection.';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'imported_transactions_supersedes_fkey'
  ) then
    alter table public.imported_transactions
      add constraint imported_transactions_supersedes_fkey
      foreign key (supersedes_imported_transaction_id)
      references public.imported_transactions (id)
      on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'imported_transactions_superseded_by_fkey'
  ) then
    alter table public.imported_transactions
      add constraint imported_transactions_superseded_by_fkey
      foreign key (superseded_by_imported_transaction_id)
      references public.imported_transactions (id)
      on delete set null;
  end if;
exception
  when others then
    raise notice 'Skipping imported_transactions self FKs: %', sqlerrm;
end;
$$;

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'categories'
  ) and not exists (
    select 1 from pg_constraint where conname = 'imported_transactions_category_id_fkey'
  ) then
    alter table public.imported_transactions
      add constraint imported_transactions_category_id_fkey
      foreign key (category_id)
      references public.categories (id)
      on delete set null;
  end if;

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'categories'
  ) and not exists (
    select 1 from pg_constraint where conname = 'imported_transactions_suggested_category_id_fkey'
  ) then
    alter table public.imported_transactions
      add constraint imported_transactions_suggested_category_id_fkey
      foreign key (suggested_category_id)
      references public.categories (id)
      on delete set null;
  end if;
exception
  when others then
    raise notice 'Skipping imported_transactions category FKs: %', sqlerrm;
end;
$$;

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'budget_items'
  ) and not exists (
    select 1 from pg_constraint where conname = 'imported_transactions_matched_budget_item_id_fkey'
  ) then
    alter table public.imported_transactions
      add constraint imported_transactions_matched_budget_item_id_fkey
      foreign key (matched_budget_item_id)
      references public.budget_items (id)
      on delete set null;
  end if;
exception
  when others then
    raise notice 'Skipping imported_transactions_matched_budget_item_id_fkey: %', sqlerrm;
end;
$$;

alter table public.imported_transactions drop constraint if exists imported_transactions_provider_check;
alter table public.imported_transactions
  add constraint imported_transactions_provider_check
  check (provider in ('plaid', 'fixture', 'manual_import'));

alter table public.imported_transactions drop constraint if exists imported_transactions_provider_lifecycle_check;
alter table public.imported_transactions
  add constraint imported_transactions_provider_lifecycle_check
  check (provider_lifecycle in ('pending', 'posted', 'removed'));

alter table public.imported_transactions drop constraint if exists imported_transactions_review_status_check;
alter table public.imported_transactions
  add constraint imported_transactions_review_status_check
  check (
    review_status in (
      'unreviewed',
      'categorized',
      'matched',
      'split',
      'unmatched_transfer',
      'transfer',
      'excluded',
      'committed'
    )
  );

alter table public.imported_transactions drop constraint if exists imported_transactions_ledger_disposition_check;
alter table public.imported_transactions
  add constraint imported_transactions_ledger_disposition_check
  check (
    ledger_disposition in (
      'none',
      'matched',
      'committed_single',
      'committed_split',
      'unmatched_transfer',
      'transfer',
      'excluded'
    )
  );

alter table public.imported_transactions drop constraint if exists imported_transactions_match_method_check;
alter table public.imported_transactions
  add constraint imported_transactions_match_method_check
  check (match_method is null or match_method in ('manual', 'suggested', 'automatic'));

alter table public.imported_transactions drop constraint if exists imported_transactions_removal_reason_check;
alter table public.imported_transactions
  add constraint imported_transactions_removal_reason_check
  check (
    removal_reason is null
    or removal_reason in ('provider_removed', 'superseded_by_posted', 'duplicate_merge')
  );

alter table public.imported_transactions drop constraint if exists imported_transactions_match_fields_check;
alter table public.imported_transactions
  add constraint imported_transactions_match_fields_check
  check (
    (matched_budget_item_id is null and matched_at is null and matched_by_user_id is null and match_method is null)
    or (
      matched_budget_item_id is not null
      and matched_at is not null
      and matched_by_user_id is not null
      and match_method is not null
    )
  );

alter table public.imported_transactions drop constraint if exists imported_transactions_matched_disposition_check;
alter table public.imported_transactions
  add constraint imported_transactions_matched_disposition_check
  check (
    ledger_disposition <> 'matched'
    or matched_budget_item_id is not null
  );

alter table public.imported_transactions drop constraint if exists imported_transactions_excluded_disposition_check;
alter table public.imported_transactions
  add constraint imported_transactions_excluded_disposition_check
  check (
    ledger_disposition <> 'excluded'
    or review_status = 'excluded'
  );

alter table public.imported_transactions drop constraint if exists imported_transactions_unmatched_transfer_disposition_check;
alter table public.imported_transactions
  add constraint imported_transactions_unmatched_transfer_disposition_check
  check (
    ledger_disposition <> 'unmatched_transfer'
    or review_status = 'unmatched_transfer'
  );

-- v1: no permanent ledger link while transaction is still pending at provider.
alter table public.imported_transactions drop constraint if exists imported_transactions_posted_for_ledger_check;
alter table public.imported_transactions
  add constraint imported_transactions_posted_for_ledger_check
  check (
    ledger_disposition not in ('matched', 'committed_single', 'committed_split')
    or provider_lifecycle = 'posted'
  );

create unique index if not exists imported_transactions_provider_uidx
  on public.imported_transactions (financial_account_id, provider, external_transaction_id);

create unique index if not exists imported_transactions_matched_budget_item_uidx
  on public.imported_transactions (matched_budget_item_id)
  where matched_budget_item_id is not null;

create unique index if not exists imported_transactions_provider_pending_uidx
  on public.imported_transactions (financial_account_id, provider, provider_pending_transaction_id)
  where provider_pending_transaction_id is not null;

create index if not exists imported_transactions_user_inbox_idx
  on public.imported_transactions (user_id, review_status, transaction_date desc);

create index if not exists imported_transactions_account_date_idx
  on public.imported_transactions (financial_account_id, transaction_date desc);

create index if not exists imported_transactions_supersedes_idx
  on public.imported_transactions (supersedes_imported_transaction_id)
  where supersedes_imported_transaction_id is not null;

create index if not exists imported_transactions_superseded_by_idx
  on public.imported_transactions (superseded_by_imported_transaction_id)
  where superseded_by_imported_transaction_id is not null;

create index if not exists imported_transactions_needs_review_idx
  on public.imported_transactions (user_id, needs_review)
  where needs_review = true;

alter table public.imported_transactions enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'imported_transactions'
      and policyname = 'Users can view their own imported transactions'
  ) then
    create policy "Users can view their own imported transactions"
    on public.imported_transactions for select to authenticated
    using (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'imported_transactions'
      and policyname = 'Users can create their own imported transactions'
  ) then
    create policy "Users can create their own imported transactions"
    on public.imported_transactions for insert to authenticated
    with check (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'imported_transactions'
      and policyname = 'Users can update their own imported transactions'
  ) then
    create policy "Users can update their own imported transactions"
    on public.imported_transactions for update to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'imported_transactions'
      and policyname = 'Users can delete their own imported transactions'
  ) then
    create policy "Users can delete their own imported transactions"
    on public.imported_transactions for delete to authenticated
    using (user_id = (select auth.uid()));
  end if;
end;
$$;
