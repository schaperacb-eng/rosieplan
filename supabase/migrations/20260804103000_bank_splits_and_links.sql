-- Phase A: transaction splits and ledger link audit rows.
-- Split amounts use the same sign as parent imported_transactions.amount.
-- Sum of splits must equal parent amount (validated by deferred trigger in 20260804105000).

create table if not exists public.imported_transaction_splits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  household_id uuid null,
  imported_transaction_id uuid not null references public.imported_transactions (id) on delete cascade,
  category_id uuid not null,
  amount numeric(14, 2) not null,
  budget_item_id uuid null,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  created_by_user_id uuid null references auth.users (id) on delete set null
);

comment on table public.imported_transaction_splits is
  'Category allocations for one imported transaction; must sum to parent amount.';
comment on column public.imported_transaction_splits.category_id is
  'Primary category reference; commit copies categories.name into budget_items.category text.';

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'categories'
  ) and not exists (
    select 1 from pg_constraint where conname = 'imported_transaction_splits_category_id_fkey'
  ) then
    alter table public.imported_transaction_splits
      add constraint imported_transaction_splits_category_id_fkey
      foreign key (category_id)
      references public.categories (id)
      on delete restrict;
  end if;
exception
  when others then
    raise notice 'Skipping imported_transaction_splits_category_id_fkey: %', sqlerrm;
end;
$$;

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'budget_items'
  ) and not exists (
    select 1 from pg_constraint where conname = 'imported_transaction_splits_budget_item_id_fkey'
  ) then
    alter table public.imported_transaction_splits
      add constraint imported_transaction_splits_budget_item_id_fkey
      foreign key (budget_item_id)
      references public.budget_items (id)
      on delete set null;
  end if;
exception
  when others then
    raise notice 'Skipping imported_transaction_splits_budget_item_id_fkey: %', sqlerrm;
end;
$$;

create unique index if not exists imported_transaction_splits_txn_sort_uidx
  on public.imported_transaction_splits (imported_transaction_id, sort_order);

create unique index if not exists imported_transaction_splits_budget_item_uidx
  on public.imported_transaction_splits (budget_item_id)
  where budget_item_id is not null;

create index if not exists imported_transaction_splits_user_id_idx
  on public.imported_transaction_splits (user_id);

create index if not exists imported_transaction_splits_imported_transaction_id_idx
  on public.imported_transaction_splits (imported_transaction_id);

alter table public.imported_transaction_splits enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'imported_transaction_splits'
      and policyname = 'Users can view their own imported transaction splits'
  ) then
    create policy "Users can view their own imported transaction splits"
    on public.imported_transaction_splits for select to authenticated
    using (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'imported_transaction_splits'
      and policyname = 'Users can create their own imported transaction splits'
  ) then
    create policy "Users can create their own imported transaction splits"
    on public.imported_transaction_splits for insert to authenticated
    with check (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'imported_transaction_splits'
      and policyname = 'Users can update their own imported transaction splits'
  ) then
    create policy "Users can update their own imported transaction splits"
    on public.imported_transaction_splits for update to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'imported_transaction_splits'
      and policyname = 'Users can delete their own imported transaction splits'
  ) then
    create policy "Users can delete their own imported transaction splits"
    on public.imported_transaction_splits for delete to authenticated
    using (user_id = (select auth.uid()));
  end if;
end;
$$;

create table if not exists public.imported_transaction_ledger_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  household_id uuid null,
  imported_transaction_id uuid not null references public.imported_transactions (id) on delete cascade,
  budget_item_id uuid not null,
  imported_transaction_split_id uuid null references public.imported_transaction_splits (id) on delete set null,
  link_kind text not null,
  created_at timestamptz not null default now(),
  created_by_user_id uuid null references auth.users (id) on delete set null
);

comment on table public.imported_transaction_ledger_links is
  'Audit trail for match and commit links between imports and budget_items.';

do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'budget_items'
  ) and not exists (
    select 1 from pg_constraint where conname = 'imported_transaction_ledger_links_budget_item_id_fkey'
  ) then
    alter table public.imported_transaction_ledger_links
      add constraint imported_transaction_ledger_links_budget_item_id_fkey
      foreign key (budget_item_id)
      references public.budget_items (id)
      on delete cascade;
  end if;
exception
  when others then
    raise notice 'Skipping imported_transaction_ledger_links_budget_item_id_fkey: %', sqlerrm;
end;
$$;

alter table public.imported_transaction_ledger_links drop constraint if exists imported_transaction_ledger_links_link_kind_check;
alter table public.imported_transaction_ledger_links
  add constraint imported_transaction_ledger_links_link_kind_check
  check (link_kind in ('match', 'commit_single', 'commit_split'));

create unique index if not exists imported_transaction_ledger_links_uidx
  on public.imported_transaction_ledger_links (imported_transaction_id, budget_item_id, link_kind);

create index if not exists imported_transaction_ledger_links_user_id_idx
  on public.imported_transaction_ledger_links (user_id);

alter table public.imported_transaction_ledger_links enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'imported_transaction_ledger_links'
      and policyname = 'Users can view their own imported transaction ledger links'
  ) then
    create policy "Users can view their own imported transaction ledger links"
    on public.imported_transaction_ledger_links for select to authenticated
    using (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'imported_transaction_ledger_links'
      and policyname = 'Users can create their own imported transaction ledger links'
  ) then
    create policy "Users can create their own imported transaction ledger links"
    on public.imported_transaction_ledger_links for insert to authenticated
    with check (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'imported_transaction_ledger_links'
      and policyname = 'Users can update their own imported transaction ledger links'
  ) then
    create policy "Users can update their own imported transaction ledger links"
    on public.imported_transaction_ledger_links for update to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'imported_transaction_ledger_links'
      and policyname = 'Users can delete their own imported transaction ledger links'
  ) then
    create policy "Users can delete their own imported transaction ledger links"
    on public.imported_transaction_ledger_links for delete to authenticated
    using (user_id = (select auth.uid()));
  end if;
end;
$$;
