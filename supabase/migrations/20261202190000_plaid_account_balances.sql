-- Transaction sync support.
-- Apply this whole file in the Supabase SQL editor after 20261202120000_plaid_vault_public_rpc.sql.
--
-- 1. Store Plaid-reported balances on financial_accounts. These are the institution's
--    current/available/limit figures, not RosiePlan's signed transaction amounts.
-- 2. Let the signed-in user read sanitized sync errors on plaid_items_client.
--    transactions_cursor and access_token_vault_id stay service-role only.

alter table public.financial_accounts
  add column if not exists current_balance numeric(14, 2),
  add column if not exists available_balance numeric(14, 2),
  add column if not exists balance_limit numeric(14, 2),
  add column if not exists balance_updated_at timestamptz;

comment on column public.financial_accounts.current_balance is
  'Plaid balances.current as reported by the institution. Null until sync. Not a RosiePlan signed amount.';
comment on column public.financial_accounts.available_balance is
  'Plaid balances.available as reported by the institution.';
comment on column public.financial_accounts.balance_limit is
  'Plaid balances.limit, usually the credit limit. Null when the institution does not send one.';

grant select (last_sync_error, last_sync_error_at)
  on table public.plaid_items
  to authenticated;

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
  updated_at,
  last_sync_error,
  last_sync_error_at
from public.plaid_items;

comment on view public.plaid_items_client is
  'Plaid connection metadata for signed-in users. Excludes access_token_vault_id and transactions_cursor.';

grant select on table public.plaid_items_client to authenticated;

notify pgrst, 'reload schema';
