-- Read-only checks before applying 20260805100000_bank_vault_plaid_token_functions.sql
-- Run in Supabase Dashboard → SQL Editor (Rose Plan project).

-- 1) Vault extension present
select extname, extversion
from pg_extension
where extname in ('supabase_vault', 'pgsodium');

-- 2) Required vault objects
select to_regclass('vault.secrets') as vault_secrets,
       to_regclass('vault.decrypted_secrets') as vault_decrypted_secrets;

-- 3) create_secret signatures (0.3.1: create_secret(text,text,text,uuid) with optional 4th arg)
select p.oid::regprocedure as signature
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'vault'
  and p.proname = 'create_secret';

-- 4) Sample create/read/delete dry run (service role / postgres only — do NOT log results in tickets)
-- select vault.create_secret('vault-smoke-test', 'rosieplan_vault_smoke', 'delete immediately');
-- select decrypted_secret from vault.decrypted_secrets where name = 'rosieplan_vault_smoke';
-- delete from vault.secrets where name = 'rosieplan_vault_smoke';

-- Post-apply: authenticated must not execute internal helpers
-- set role authenticated; select internal.get_plaid_access_token('00000000-0000-0000-0000-000000000000'::uuid); -- expect permission denied
