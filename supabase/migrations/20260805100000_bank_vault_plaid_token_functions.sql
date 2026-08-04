-- Phase A: Supabase Vault helpers for Plaid access tokens (service_role only).
-- BLOCKED unless supabase_vault is installed and vault.create_secret / vault.decrypted_secrets exist.
-- Supabase Vault 0.3.x: create_secret(secret, name, description, key_id uuid DEFAULT NULL)
-- returns uuid. Three-argument calls are valid when the fourth parameter uses its default.
-- Read: vault.decrypted_secrets.decrypted_secret. Delete: DELETE FROM vault.secrets WHERE id = ...
-- Do not apply this file until read-only verification queries succeed (see docs/bank-migration-verification.sql).

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'supabase_vault') then
    raise exception
      'Bank vault migration blocked: extension supabase_vault is not installed on this database.';
  end if;

  if to_regclass('vault.secrets') is null then
    raise exception
      'Bank vault migration blocked: schema vault.secrets is missing.';
  end if;

  if to_regclass('vault.decrypted_secrets') is null then
    raise exception
      'Bank vault migration blocked: view vault.decrypted_secrets is missing.';
  end if;

  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'vault'
      and p.proname = 'create_secret'
  ) then
    raise exception
      'Bank vault migration blocked: function vault.create_secret is missing.';
  end if;
end;
$$;

create schema if not exists internal;

comment on schema internal is
  'Server-only helpers (Plaid token vault access). Not exposed to PostgREST clients.';

revoke all on schema internal from public, anon, authenticated;
grant usage on schema internal to service_role;

create or replace function internal.store_plaid_access_token(
  p_plaid_item_row_id uuid,
  p_access_token text,
  p_secret_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, vault, public
as $$
declare
  v_secret_id uuid;
  v_name text;
begin
  if p_access_token is null or length(trim(p_access_token)) = 0 then
    raise exception 'access_token must not be empty';
  end if;

  v_name := coalesce(p_secret_name, 'plaid_item_' || p_plaid_item_row_id::text);

  v_secret_id := vault.create_secret(p_access_token, v_name, 'Plaid access token');

  update public.plaid_items
  set
    access_token_vault_id = v_secret_id,
    updated_at = now()
  where id = p_plaid_item_row_id;

  if not found then
    raise exception 'plaid_items row % not found', p_plaid_item_row_id;
  end if;

  return v_secret_id;
end;
$$;

create or replace function internal.get_plaid_access_token(p_plaid_item_row_id uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, vault, public
as $$
declare
  v_secret_id uuid;
  v_secret text;
begin
  select pi.access_token_vault_id
  into v_secret_id
  from public.plaid_items pi
  where pi.id = p_plaid_item_row_id;

  if v_secret_id is null then
    raise exception 'No vault secret for plaid_items %', p_plaid_item_row_id;
  end if;

  select ds.decrypted_secret
  into v_secret
  from vault.decrypted_secrets ds
  where ds.id = v_secret_id;

  if v_secret is null then
    raise exception 'Vault secret % not found for plaid_items %', v_secret_id, p_plaid_item_row_id;
  end if;

  return v_secret;
end;
$$;

create or replace function internal.delete_plaid_access_token(p_plaid_item_row_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, vault, public
as $$
declare
  v_secret_id uuid;
begin
  select pi.access_token_vault_id
  into v_secret_id
  from public.plaid_items pi
  where pi.id = p_plaid_item_row_id;

  if v_secret_id is null then
    return;
  end if;

  delete from vault.secrets vs
  where vs.id = v_secret_id;

  update public.plaid_items pi
  set
    access_token_vault_id = null,
    updated_at = now()
  where pi.id = p_plaid_item_row_id;
end;
$$;

revoke all on function internal.store_plaid_access_token(uuid, text, text) from public, anon, authenticated;
revoke all on function internal.get_plaid_access_token(uuid) from public, anon, authenticated;
revoke all on function internal.delete_plaid_access_token(uuid) from public, anon, authenticated;

grant execute on function internal.store_plaid_access_token(uuid, text, text) to service_role;
grant execute on function internal.get_plaid_access_token(uuid) to service_role;
grant execute on function internal.delete_plaid_access_token(uuid) to service_role;

comment on function internal.store_plaid_access_token(uuid, text, text) is
  'Persist Plaid access token in Vault; updates plaid_items.access_token_vault_id. service_role only.';
comment on function internal.get_plaid_access_token(uuid) is
  'Read Plaid access token from Vault for sync. service_role only.';
