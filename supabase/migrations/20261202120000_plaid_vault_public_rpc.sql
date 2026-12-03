-- Plaid Sandbox connectivity: call Vault helpers from the Next.js service-role client.
--
-- internal.store/get/delete_plaid_access_token are service_role-only and live in a schema
-- PostgREST does not expose. supabase-js can call public functions with the service role key.
-- These wrappers do not widen access: EXECUTE stays revoked from anon and authenticated.
--
-- Also lock plaid_items.access_token_vault_id. A column-level REVOKE does not override a
-- table-level GRANT (PostgreSQL allows the column when either privilege is present), and
-- Supabase grants table-level privileges by default. Replace authenticated/anon table
-- privileges with column grants that omit the vault id, sync cursor, and sync errors.

revoke all on table public.plaid_items from public, anon, authenticated;

grant select (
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
) on table public.plaid_items to authenticated;

grant insert (
  user_id,
  household_id,
  plaid_item_id,
  plaid_institution_id,
  institution_name,
  connection_status,
  consent_expiration_time,
  last_successful_sync_at,
  reauth_required_at,
  disconnected_at
) on table public.plaid_items to authenticated;

grant update (
  household_id,
  plaid_institution_id,
  institution_name,
  connection_status,
  consent_expiration_time,
  last_successful_sync_at,
  reauth_required_at,
  disconnected_at,
  updated_at
) on table public.plaid_items to authenticated;

grant delete on table public.plaid_items to authenticated;

grant select on table public.plaid_items_client to authenticated;

comment on table public.plaid_items is
  'Institution connections. access_token_vault_id, transactions_cursor, and last_sync_error* are service_role only.';

create or replace function public.store_plaid_access_token(
  p_plaid_item_row_id uuid,
  p_access_token text,
  p_secret_name text default null
)
returns uuid
language sql
volatile
security invoker
set search_path = pg_catalog, internal, public
as $$
  select internal.store_plaid_access_token(
    p_plaid_item_row_id,
    p_access_token,
    p_secret_name
  );
$$;

create or replace function public.get_plaid_access_token(p_plaid_item_row_id uuid)
returns text
language sql
volatile
security invoker
set search_path = pg_catalog, internal, public
as $$
  select internal.get_plaid_access_token(p_plaid_item_row_id);
$$;

create or replace function public.delete_plaid_access_token(p_plaid_item_row_id uuid)
returns void
language plpgsql
volatile
security invoker
set search_path = pg_catalog, internal, public
as $$
begin
  perform internal.delete_plaid_access_token(p_plaid_item_row_id);
end;
$$;

revoke all on function public.store_plaid_access_token(uuid, text, text) from public, anon, authenticated;
revoke all on function public.get_plaid_access_token(uuid) from public, anon, authenticated;
revoke all on function public.delete_plaid_access_token(uuid) from public, anon, authenticated;

grant execute on function public.store_plaid_access_token(uuid, text, text) to service_role;
grant execute on function public.get_plaid_access_token(uuid) to service_role;
grant execute on function public.delete_plaid_access_token(uuid) to service_role;

comment on function public.store_plaid_access_token(uuid, text, text) is
  'Service-role PostgREST wrapper for internal.store_plaid_access_token. Do not grant to authenticated.';
comment on function public.get_plaid_access_token(uuid) is
  'Service-role PostgREST wrapper for internal.get_plaid_access_token. Returns the access token. Do not grant to authenticated.';
comment on function public.delete_plaid_access_token(uuid) is
  'Service-role PostgREST wrapper for internal.delete_plaid_access_token. Do not grant to authenticated.';

notify pgrst, 'reload schema';
