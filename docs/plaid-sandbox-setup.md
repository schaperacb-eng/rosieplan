# Plaid Sandbox setup

RosiePlan can link a Plaid Sandbox institution and list the accounts it returns. Access tokens stay on the server. They are written with `public.store_plaid_access_token`, which calls the Vault helper in `internal`. Transaction sync, the review inbox, webhooks, and production bank connections are later phases.

## 1. Plaid keys

Create a [Plaid](https://dashboard.plaid.com/signup) account and copy the Sandbox client id and secret from the dashboard keys page. Use the Sandbox secret, not the Production secret.

## 2. Environment

Copy `.env.example` to `.env.local` and fill in:

| Variable | Notes |
| --- | --- |
| `PLAID_CLIENT_ID` | Sandbox client id |
| `PLAID_SECRET` | Sandbox secret |
| `PLAID_ENV` | `sandbox` (default) or `production` |
| `NEXT_PUBLIC_SUPABASE_URL` | Existing project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Existing publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only. Required so the exchange route can call the Vault helpers. |

Do not prefix `PLAID_SECRET` or `SUPABASE_SERVICE_ROLE_KEY` with `NEXT_PUBLIC_`, and do not commit `.env.local`.

Optional:

- `PLAID_TRANSACTIONS_DAYS_REQUESTED` (1–730, default 90). Plaid locks this per Item when the Item is created. Set it before linking if you want more history for the later sync phase.
- `PLAID_WEBHOOK_URL` (https only). Passed through on link-token create when set. The webhook route is not implemented yet.
- `PLAID_REDIRECT_URI`. Required only for OAuth institutions. Register the same URI in the Plaid dashboard. `http://localhost:3000/dashboard/accounts` is fine for local Sandbox.

## 3. Database

Apply the bank migrations through `supabase/migrations/20261202120000_plaid_vault_public_rpc.sql`, including:

- `20260804100000_bank_financial_accounts.sql`
- `20260804101000_bank_plaid_items.sql`
- `20260805100000_bank_vault_plaid_token_functions.sql` (needs the `supabase_vault` extension)
- `20261202120000_plaid_vault_public_rpc.sql`

The last migration adds `public.store_plaid_access_token`, `public.get_plaid_access_token`, and `public.delete_plaid_access_token`. Those wrappers exist because PostgREST does not expose the `internal` schema. Execute is granted only to `service_role`. It also replaces authenticated table grants on `plaid_items` with column grants that omit `access_token_vault_id`, so a signed-in user cannot read or write the vault id. A column-level `REVOKE` does not override a table-level `GRANT`.

From the Supabase SQL editor or CLI, after the migration, reload the API schema if new functions do not show up (the migration sends `notify pgrst, 'reload schema'`).

## 4. Try it

1. `npm run dev`
2. Sign in and open **Accounts** (`/dashboard/accounts`).
3. Choose **Connect a bank**.
4. In Plaid Link, search for **First Platypus Bank** (`ins_109508`). This Sandbox institution does not use OAuth.
5. Username `user_good`, password `pass_good`. If Link asks for a device code, use `1234`.
6. After Link closes, the page lists the institution and its accounts (names, masks, and account kinds).

The connection status stays `pending_initial_sync` until a later phase imports transactions. The Accounts page labels that status as connected and says transactions have not been imported.

Special Sandbox users such as `user_transactions_dynamic` (any non-blank password) also need a non-OAuth institution such as First Platypus Bank. OAuth Sandbox institutions need `PLAID_REDIRECT_URI` registered in the Plaid dashboard.

## What this phase stores

- A `plaid_items` row for the signed-in user, without the access token column.
- The access token in Supabase Vault, referenced by `access_token_vault_id` (not readable by the signed-in role).
- One `financial_accounts` row per Plaid account (`source = plaid`).

Balances are not stored. The current `financial_accounts` table has no balance columns. The link token requests the Transactions product so a later sync can use the same Item.

## Deviations from the architecture notes

- Exchange does not call `/transactions/sync` and does not set `connection_status` to `active`. Sync is a later phase. The cursor stays null so the first sync can start from the beginning. The UI still shows the linked accounts.
- Institution display name comes from `/accounts/get` (`item.institution_name`). Link metadata is used only when Plaid omits the name and the institution id matches.
- `PLAID_ENV=development` is rejected. The current Plaid SDK exposes Sandbox and Production base URLs.
- `lib/supabase/service.ts` is used only after `getUser()` succeeds, and only on the exchange route.

Deleting a `plaid_items` row that still has accounts will fail: `financial_accounts.plaid_item_id` is `ON DELETE SET NULL`, and the source check requires that column when `source = plaid`. Rollback during a failed exchange deletes the account rows first. A later disconnect flow should mark the item disconnected and delete the Vault secret instead of deleting the item out from under its accounts.
