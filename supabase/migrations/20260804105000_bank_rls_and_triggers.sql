-- Phase A: ownership helpers, owner sync triggers, split-sum validation.
-- v1 RLS remains user_id-only on bank tables; user_can_access_bank_row is user_id-only until households.

create or replace function public.user_can_access_bank_row(
  row_user_id uuid,
  row_household_id uuid
)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  -- v1 personal ownership only. Extend with household_members when households ship.
  select row_user_id = (select auth.uid());
$$;

comment on function public.user_can_access_bank_row(uuid, uuid) is
  'v1: equivalent to row_user_id = auth.uid(). household_id ignored until household RLS migration.';

create or replace function public.set_imported_transaction_owner_from_account()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  account_user_id uuid;
  account_household_id uuid;
begin
  select fa.user_id, fa.household_id
  into account_user_id, account_household_id
  from public.financial_accounts fa
  where fa.id = new.financial_account_id;

  if account_user_id is null then
    raise exception 'financial_account_id % not found', new.financial_account_id;
  end if;

  new.user_id := account_user_id;
  new.household_id := account_household_id;
  return new;
end;
$$;

drop trigger if exists imported_transactions_set_owner_from_account on public.imported_transactions;
create trigger imported_transactions_set_owner_from_account
before insert or update of financial_account_id on public.imported_transactions
for each row
execute function public.set_imported_transaction_owner_from_account();

create or replace function public.enforce_imported_transaction_owner_on_update()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if new.financial_account_id is distinct from old.financial_account_id then
    return new;
  end if;

  if new.user_id is distinct from old.user_id or new.household_id is distinct from old.household_id then
    raise exception 'user_id and household_id are derived from financial_account_id and cannot be set directly';
  end if;

  return new;
end;
$$;

drop trigger if exists imported_transactions_forbid_owner_spoof on public.imported_transactions;
create trigger imported_transactions_forbid_owner_spoof
before update on public.imported_transactions
for each row
execute function public.enforce_imported_transaction_owner_on_update();

create or replace function public.set_imported_transaction_split_owner_from_transaction()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  txn_user_id uuid;
  txn_household_id uuid;
begin
  select it.user_id, it.household_id
  into txn_user_id, txn_household_id
  from public.imported_transactions it
  where it.id = new.imported_transaction_id;

  if txn_user_id is null then
    raise exception 'imported_transaction_id % not found', new.imported_transaction_id;
  end if;

  new.user_id := txn_user_id;
  new.household_id := txn_household_id;
  return new;
end;
$$;

drop trigger if exists imported_transaction_splits_set_owner_from_transaction on public.imported_transaction_splits;
create trigger imported_transaction_splits_set_owner_from_transaction
before insert or update of imported_transaction_id on public.imported_transaction_splits
for each row
execute function public.set_imported_transaction_split_owner_from_transaction();

create or replace function public.enforce_imported_child_owner_on_update()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_table_name = 'imported_transaction_splits'
     and new.imported_transaction_id is distinct from old.imported_transaction_id then
    return new;
  end if;

  if tg_table_name = 'imported_transaction_ledger_links'
     and new.imported_transaction_id is distinct from old.imported_transaction_id then
    return new;
  end if;

  if tg_table_name = 'imported_transaction_provider_payloads'
     and new.imported_transaction_id is distinct from old.imported_transaction_id then
    return new;
  end if;

  if tg_table_name = 'imported_transaction_sync_events'
     and new.imported_transaction_id is distinct from old.imported_transaction_id then
    return new;
  end if;

  if new.user_id is distinct from old.user_id or new.household_id is distinct from old.household_id then
    raise exception 'user_id and household_id are derived from the parent row and cannot be set directly';
  end if;

  return new;
end;
$$;

drop trigger if exists imported_transaction_splits_forbid_owner_spoof on public.imported_transaction_splits;
create trigger imported_transaction_splits_forbid_owner_spoof
before update on public.imported_transaction_splits
for each row
execute function public.enforce_imported_child_owner_on_update();

create or replace function public.set_imported_transaction_ledger_link_owner_from_transaction()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  txn_user_id uuid;
  txn_household_id uuid;
begin
  select it.user_id, it.household_id
  into txn_user_id, txn_household_id
  from public.imported_transactions it
  where it.id = new.imported_transaction_id;

  if txn_user_id is null then
    raise exception 'imported_transaction_id % not found', new.imported_transaction_id;
  end if;

  new.user_id := txn_user_id;
  new.household_id := txn_household_id;
  return new;
end;
$$;

drop trigger if exists imported_transaction_ledger_links_set_owner_from_transaction
  on public.imported_transaction_ledger_links;
create trigger imported_transaction_ledger_links_set_owner_from_transaction
before insert or update of imported_transaction_id on public.imported_transaction_ledger_links
for each row
execute function public.set_imported_transaction_ledger_link_owner_from_transaction();

drop trigger if exists imported_transaction_ledger_links_forbid_owner_spoof
  on public.imported_transaction_ledger_links;
create trigger imported_transaction_ledger_links_forbid_owner_spoof
before update on public.imported_transaction_ledger_links
for each row
execute function public.enforce_imported_child_owner_on_update();

create or replace function public.validate_imported_transaction_split_sum()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  txn_id uuid;
  parent_amount numeric(14, 2);
  split_total numeric(14, 2);
begin
  txn_id := coalesce(new.imported_transaction_id, old.imported_transaction_id);

  select it.amount
  into parent_amount
  from public.imported_transactions it
  where it.id = txn_id;

  if parent_amount is null then
    return null;
  end if;

  select coalesce(sum(its.amount), 0)::numeric(14, 2)
  into split_total
  from public.imported_transaction_splits its
  where its.imported_transaction_id = txn_id;

  if split_total is distinct from parent_amount then
    raise exception
      using
        errcode = '23514',
        message = format(
          'imported_transaction_splits must sum to imported_transactions.amount (%s != %s)',
          split_total,
          parent_amount
        );
  end if;

  return null;
end;
$$;

comment on function public.validate_imported_transaction_split_sum() is
  'Deferred constraint: split lines must equal parent amount exactly (numeric 14,2).';

drop trigger if exists imported_transaction_splits_sum_check on public.imported_transaction_splits;
create constraint trigger imported_transaction_splits_sum_check
after insert or update or delete on public.imported_transaction_splits
deferrable initially deferred
for each row
execute function public.validate_imported_transaction_split_sum();

create or replace function public.set_provider_payload_owner_from_transaction()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  select it.user_id
  into new.user_id
  from public.imported_transactions it
  where it.id = new.imported_transaction_id;

  if new.user_id is null then
    raise exception 'imported_transaction_id % not found', new.imported_transaction_id;
  end if;

  return new;
end;
$$;

drop trigger if exists imported_transaction_provider_payloads_set_owner
  on public.imported_transaction_provider_payloads;
create trigger imported_transaction_provider_payloads_set_owner
before insert or update of imported_transaction_id on public.imported_transaction_provider_payloads
for each row
execute function public.set_provider_payload_owner_from_transaction();

drop trigger if exists imported_transaction_provider_payloads_forbid_owner_spoof
  on public.imported_transaction_provider_payloads;
create trigger imported_transaction_provider_payloads_forbid_owner_spoof
before update on public.imported_transaction_provider_payloads
for each row
execute function public.enforce_imported_child_owner_on_update();

create or replace function public.set_sync_event_owner_from_transaction()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  select it.user_id
  into new.user_id
  from public.imported_transactions it
  where it.id = new.imported_transaction_id;

  if new.user_id is null then
    raise exception 'imported_transaction_id % not found', new.imported_transaction_id;
  end if;

  return new;
end;
$$;

drop trigger if exists imported_transaction_sync_events_set_owner on public.imported_transaction_sync_events;
create trigger imported_transaction_sync_events_set_owner
before insert or update of imported_transaction_id on public.imported_transaction_sync_events
for each row
execute function public.set_sync_event_owner_from_transaction();

drop trigger if exists imported_transaction_sync_events_forbid_owner_spoof
  on public.imported_transaction_sync_events;
create trigger imported_transaction_sync_events_forbid_owner_spoof
before update on public.imported_transaction_sync_events
for each row
execute function public.enforce_imported_child_owner_on_update();

notify pgrst, 'reload schema';
