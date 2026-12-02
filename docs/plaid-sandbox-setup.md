# Plaid Sandbox setup

RosiePlan can link a bank, import its transactions, and assign them to budget categories. Access tokens stay on the server. They are written and read with the Vault helpers `public.store_plaid_access_token` and `public.get_plaid_access_token`. Webhooks are a later phase. Sandbox is the default.

## Apply this SQL before the review inbox

If balances and sync already work, paste this one new file into the Supabase SQL editor and run it:

`supabase/migrations/20261202210000_merchant_category_rules.sql`

It adds `merchant_category_rules` plus `merchant_rule_id` and `auto_assigned` on `imported_transactions`. It does not touch access tokens. The file ends with `notify pgrst, 'reload schema'`.

If you have not applied the balance migration yet, run that first:

`supabase/migrations/20261202190000_plaid_account_balances.sql`

For a brand-new database, apply every file in `supabase/migrations` in filename order, including both of those.

## 1. Plaid keys

Create a [Plaid](https://dashboard.plaid.com/signup) account and copy the Sandbox client id and secret from the dashboard keys page. Use the Sandbox secret, not the Production secret.

## 2. Environment

Copy `.env.example` to `.env.local` and fill in:

| Variable | Notes |
| --- | --- |
| `PLAID_CLIENT_ID` | Sandbox client id |
| `PLAID_SECRET` | Sandbox secret |
| `PLAID_ENV` | `sandbox` (default) or `production`. `development` is rejected; Plaid retired that environment. |
| `NEXT_PUBLIC_SUPABASE_URL` | Existing project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Existing publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only. Required so the exchange route can call the Vault helpers. |

Do not prefix `PLAID_SECRET` or `SUPABASE_SERVICE_ROLE_KEY` with `NEXT_PUBLIC_`, and do not commit `.env.local`.

Optional:

- `PLAID_TRANSACTIONS_DAYS_REQUESTED` (1–730, default 90). Plaid locks this per Item when the Item is created. Set it before linking if you want more history for the later sync phase.
- `PLAID_WEBHOOK_URL` (https only). Passed through on link-token create when set. The webhook route is not implemented yet.
- `PLAID_REDIRECT_URI`. Required only for OAuth institutions. Register the same URI in the Plaid dashboard. `http://localhost:3000/dashboard/accounts` is fine for local Sandbox.

## 3. Database

Apply the bank migrations through `supabase/migrations/20261202210000_merchant_category_rules.sql`, including:

- `20260804100000_bank_financial_accounts.sql`
- `20260804101000_bank_plaid_items.sql`
- `20260804102000_bank_imported_transactions.sql`
- `20260805100000_bank_vault_plaid_token_functions.sql` (needs the `supabase_vault` extension)
- `20261202120000_plaid_vault_public_rpc.sql`
- `20261202190000_plaid_account_balances.sql`
- `20261202210000_merchant_category_rules.sql`

The last migration adds `public.store_plaid_access_token`, `public.get_plaid_access_token`, and `public.delete_plaid_access_token`. Those wrappers exist because PostgREST does not expose the `internal` schema. Execute is granted only to `service_role`. It also replaces authenticated table grants on `plaid_items` with column grants that omit `access_token_vault_id`, so a signed-in user cannot read or write the vault id. A column-level `REVOKE` does not override a table-level `GRANT`.

From the Supabase SQL editor or CLI, after the migration, reload the API schema if new functions do not show up (the migration sends `notify pgrst, 'reload schema'`).

## 4. Production access

Keep `PLAID_ENV=sandbox` until Plaid approves the app for real banks. In the [Plaid dashboard](https://dashboard.plaid.com), request Production access and complete the company and security questions. After approval, set `PLAID_SECRET` to the Production secret and `PLAID_ENV=production`. The Sandbox secret will not work against Production, and the Production secret will not work against Sandbox. OAuth institutions also need `PLAID_REDIRECT_URI` registered on the Production dashboard.

## 5. Try it

1. `npm run dev`
2. Sign in and open **Accounts** (`/dashboard/accounts`).
3. Choose **Connect a bank**.
4. In Plaid Link, search for **First Platypus Bank** or **Tartan Bank**. These Sandbox institutions do not use OAuth.
5. Username `user_good`, password `pass_good`. If Link asks for a device code, use `1234`.
6. After Link closes, Accounts shows each account with its current and available balance. A new connection syncs transactions immediately.
7. Open **Transactions** (or View transactions on an account). You should see date, merchant, amount, account, a Pending badge when it applies, and the Plaid category. Spending shows as a negative pink amount. Income, refunds, and deposits show as a positive sage amount. The database still stores Plaid's own sign. Account balances stay as the bank reported them.
8. If you linked a bank before this update, it is still `pending_initial_sync`. Click **Sync now** on that institution, then open Transactions.

A failed sync leaves the bank connected. The card shows the error, and Sync now tries again. Webhooks are not required; Sync now and the sync that runs after linking are enough. A later webhook can call the same sync helper.

Special Sandbox users such as `user_transactions_dynamic` (any non-blank password) also need a non-OAuth institution such as First Platypus Bank. OAuth Sandbox institutions need `PLAID_REDIRECT_URI` registered in the Plaid dashboard.

## What gets stored

- A `plaid_items` row for the signed-in user. The access token stays in Vault. The sync cursor stays on the server.
- One `financial_accounts` row per Plaid account, including current, available, and limit balances from Plaid.
- One `imported_transactions` row per bank transaction. Pending rows are hidden after the posted version arrives. Removed rows stay in the database but not in the list. Budget rows are not created.

## Notes

- Institution display name comes from `/accounts/get`. Link metadata is only a fallback when Plaid omits the name and the institution id matches.
- `PLAID_ENV=development` is rejected. Use `sandbox` or `production`.
- The service-role client is used only after `getUser()` succeeds, on link exchange and sync.

Deleting a `plaid_items` row that still has accounts will fail: `financial_accounts.plaid_item_id` is `ON DELETE SET NULL`, and the source check requires that column when `source = plaid`. Rollback during a failed exchange deletes the account rows first. A later disconnect flow should mark the item disconnected and delete the Vault secret instead of deleting the item out from under its accounts.
