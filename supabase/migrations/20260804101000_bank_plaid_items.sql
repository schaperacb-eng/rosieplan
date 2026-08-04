-- Phase A: Plaid Item (institution connection) metadata.
-- access_token_vault_id references Supabase Vault; never expose to authenticated clients.
-- plaid_item_id FK on financial_accounts is added after this table exists.

create table if not exists public.plaid_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  household_id uuid null,
  plaid_item_id text not null, -- External Plaid Item ID (not the local uuid primary key `id`).
  plaid_institution_id text null,
  institution_name text null,
  connection_status text not null default 'pending_initial_sync',
  access_token_vault_id uuid null,
  consent_expiration_time timestamptz null,
  transactions_cursor text null,
  last_successful_sync_at timestamptz null,
  last_sync_error text null,
  last_sync_error_at timestamptz null,
  reauth_required_at timestamptz null,
  disconnected_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.plaid_items is
  'One row per Plaid Item (institution login). Tokens live in Vault, referenced by access_token_vault_id.';
comment on column public.plaid_items.access_token_vault_id is
  'Vault secret UUID. SELECT revoked for authenticated; server/service_role only.';
comment on column public.plaid_items.connection_status is
  'Sync/link lifecycle: pending_initial_sync, active, syncing, error, login_required, disconnected, revoked.';

alter table public.plaid_items drop constraint if exists plaid_items_connection_status_check;
alter table public.plaid_items
  add constraint plaid_items_connection_status_check
  check (
    connection_status in (
      'pending_initial_sync',
      'active',
      'syncing',
      'error',
      'login_required',
      'disconnected',
      'revoked'
    )
  );

-- Provider-level dedup: external Plaid Item ID (plaid_item_id text) is globally unique per Plaid.
-- Subsumes per-user dedup: the same external id cannot be linked twice for any user.
create unique index if not exists plaid_items_external_plaid_item_uidx
  on public.plaid_items (plaid_item_id);

create index if not exists plaid_items_user_id_idx on public.plaid_items (user_id);
create index if not exists plaid_items_connection_status_idx on public.plaid_items (connection_status);
create index if not exists plaid_items_household_id_idx
  on public.plaid_items (household_id)
  where household_id is not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'financial_accounts_plaid_item_id_fkey'
  ) then
    alter table public.financial_accounts
      add constraint financial_accounts_plaid_item_id_fkey
      foreign key (plaid_item_id)
      references public.plaid_items (id)
      on delete set null;
  end if;
end;
$$;

-- Client-safe view: security_invoker applies base-table RLS; omits vault id, sync cursor, and internal errors.
create or replace view public.plaid_items_client
with (security_invoker = true)
as
select
  id,
  user_id,
  household_id,
  plaid_item_id,
  plaid_institution_id,
  institution_name,
  connection_status,
  consent_expiration_time,
  last_successful_sync_at,
  reauth_required_at,
  disconnected_at,
  created_at,
  updated_at
from public.plaid_items;

comment on view public.plaid_items_client is
  'Plaid connection metadata for authenticated clients; excludes access_token_vault_id, transactions_cursor, last_sync_error*.';

alter table public.plaid_items enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'plaid_items'
      and policyname = 'Users can view their own plaid items'
  ) then
    create policy "Users can view their own plaid items"
    on public.plaid_items for select to authenticated
    using (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'plaid_items'
      and policyname = 'Users can create their own plaid items'
  ) then
    create policy "Users can create their own plaid items"
    on public.plaid_items for insert to authenticated
    with check (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'plaid_items'
      and policyname = 'Users can update their own plaid items'
  ) then
    create policy "Users can update their own plaid items"
    on public.plaid_items for update to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'plaid_items'
      and policyname = 'Users can delete their own plaid items'
  ) then
    create policy "Users can delete their own plaid items"
    on public.plaid_items for delete to authenticated
    using (user_id = (select auth.uid()));
  end if;
end;
$$;

-- Column-level deny for vault id on base table (defense in depth with plaid_items_client view).
revoke select (access_token_vault_id) on public.plaid_items from anon, authenticated;

grant select on public.plaid_items_client to authenticated;
