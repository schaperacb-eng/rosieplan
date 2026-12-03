-- Bank migration security tests (staging only).
-- Run after migrations 1–8. Each block uses BEGIN…ROLLBACK unless noted read-only.
-- Requires two test auth users (replace UUIDs) or use Supabase test helpers.
-- After 20261202120000_plaid_vault_public_rpc.sql, also run sections 11–12.

-- =============================================================================
-- Read-only: RLS policies and grants inventory
-- =============================================================================
select schemaname, tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public'
  and tablename in (
    'financial_accounts',
    'plaid_items',
    'imported_transactions',
    'plaid_webhook_events',
    'imported_transaction_provider_payloads'
  )
order by tablename, policyname;

-- =============================================================================
-- 1–2) User A cannot read User B financial_accounts / imported_transactions
-- Set JWT to user A, then:
--   select * from public.financial_accounts where user_id = '<user_b_uuid>';  -- expect 0 rows
--   select * from public.imported_transactions where user_id = '<user_b_uuid>'; -- expect 0 rows
-- =============================================================================

-- =============================================================================
-- 3) authenticated cannot select access_token_vault_id
-- =============================================================================
begin;
set local role authenticated;
-- expect: ERROR permission denied for column access_token_vault_id
-- select access_token_vault_id from public.plaid_items limit 1;
rollback;

-- =============================================================================
-- 4) plaid_items_client respects RLS (security_invoker = true)
-- =============================================================================
-- select reloptions from pg_class c join pg_namespace n on n.oid = c.relnamespace
-- where n.nspname = 'public' and c.relname = 'plaid_items_client';
-- expect array containing security_invoker=true
-- As user A: select * from public.plaid_items_client; -- only A rows

-- =============================================================================
-- 5) authenticated cannot call internal Vault helpers
-- =============================================================================
begin;
set local role authenticated;
-- expect permission denied:
-- select internal.get_plaid_access_token('00000000-0000-0000-0000-000000000000'::uuid);
rollback;

-- =============================================================================
-- 6) Spoofed child user_id rejected (service/postgres sets up rows, then authenticated)
-- =============================================================================
-- As postgres: create account + import for user A.
-- As authenticated user A:
--   update public.imported_transaction_splits set user_id = '<other_uuid>' where ...;
-- expect: user_id and household_id are derived... cannot be set directly

-- =============================================================================
-- 7) Duplicate external transaction rejected
-- =============================================================================
begin;
-- insert two rows same (financial_account_id, provider, external_transaction_id)
-- expect unique violation on imported_transactions_provider_uidx
rollback;

-- =============================================================================
-- 8) Pending cannot be committed (ledger disposition)
-- =============================================================================
begin;
-- update public.imported_transactions
-- set ledger_disposition = 'committed_single', provider_lifecycle = 'pending'
-- where id = '<posted_row_id>';
-- expect CHECK violation imported_transactions_posted_for_ledger_check
rollback;

-- =============================================================================
-- 9) Split totals must equal parent (deferrable constraint trigger)
-- =============================================================================
begin;
-- insert parent amount 100.00; insert splits 60 + 30; commit;
-- expect: imported_transaction_splits must sum to imported_transactions.amount
rollback;

-- =============================================================================
-- 10) Webhook and raw payload deny authenticated
-- =============================================================================
begin;
set local role authenticated;
-- select * from public.plaid_webhook_events limit 1; -- expect 0 rows (RLS deny)
-- select * from public.imported_transaction_provider_payloads limit 1; -- expect 0 rows
rollback;

-- =============================================================================
-- 11) authenticated cannot execute public Vault wrappers
-- =============================================================================
begin;
set local role authenticated;
-- select public.get_plaid_access_token('00000000-0000-0000-0000-000000000000'::uuid);
-- select public.store_plaid_access_token('00000000-0000-0000-0000-000000000000'::uuid, 'nope', null);
-- expect: permission denied for function
rollback;

-- =============================================================================
-- 12) authenticated cannot read or update access_token_vault_id
-- Column grants omit the vault id; a column REVOKE alone does not override a table GRANT.
-- =============================================================================
begin;
set local role authenticated;
-- select access_token_vault_id from public.plaid_items limit 1; -- permission denied
-- update public.plaid_items set access_token_vault_id = gen_random_uuid(); -- permission denied
rollback;
