# RosiePlan Bank Integration Architecture (Plaid)

**Status:** Planning document only — no Plaid SDK, migrations, or production connections in scope.  
**Primary provider:** [Plaid Transactions](https://plaid.com/docs/api/products/transactions/) (Sandbox first).  
**Out of scope:** ACH transfers, payment initiation, Investment/Balance-only products as v1 requirements.

**Migration-ready DDL, RLS, constraints, and phased migrations:** see [`bank-integration-schema-design.md`](./bank-integration-schema-design.md).

---

## 1. Goals and principles

RosiePlan’s monthly ledger lives in `budgets` / `budget_items` with user-owned RLS (`user_id = auth.uid()`), category names stored as **text** on items (parallel `categories` table for pickers), and specialized links to `savings_accounts` and `loans`. Bank import must:

- **Not mutate the budget** until the user reviews and commits.
- Keep **one row per bank transaction** in the import layer; splits are child allocations.
- **Deduplicate in the database** using provider IDs and stable keys.
- Keep **Plaid access tokens server-only** (never client components, never browser storage).
- Leave a clean path to **households / shared envelopes** without rewriting ownership later.

---

## 2. Current ledger model (baseline)

| Concept | Today | Implication for bank import |
|--------|--------|-----------------------------|
| Month scope | `budget_items.budget_id` → `budgets.month` (`YYYY-MM`) | Imported txns are dated; budget impact is resolved at **review/commit** time into the correct month. |
| Category | `budget_items.category` (text) | Splits should store **category name** (v1) plus optional `category_id` UUID for future FK migration. |
| Cleared / actual | `paid`, `actual_amount` | Bank “posted” aligns with cleared; pending imports should not set `paid` on ledger rows until posted + accepted. |
| Savings | `savings_account_id`, `savings_direction` on item | Transfers between accounts need **transfer** review status and pair linking (see §7). |
| Loans | `loan_id`, payment types on item | Credit card / loan payments may **match** existing loan-linked items rather than auto-creating duplicates. |
| Copy dedup | `buildBudgetItemFingerprint(name, category, budget_amount, type, date)` | **Insufficient** for bank dedup; use provider IDs + optional fingerprint for **match suggestions** only. |

**Recommendation:** Treat `imported_transactions` as the system of record for bank activity; create or link `budget_items` only through explicit review actions (§6).

---

## 3. Domain model overview

```mermaid
erDiagram
  households ||--o{ household_members : has
  households ||--o{ financial_accounts : owns
  plaid_items ||--o{ financial_accounts : links
  financial_accounts ||--o{ imported_transactions : contains
  imported_transactions ||--o{ imported_transaction_splits : splits
  imported_transactions ||--o| imported_transactions : pending_posted
  imported_transaction_splits ||--o| budget_items : commits_to
  imported_transactions ||--o| budget_items : matches
  categories ||--o{ imported_transaction_splits : categorizes
  plaid_items ||--|| plaid_item_secrets : token
  plaid_webhook_events }o--|| plaid_items : references
```

*Households are schema-ready in v1 (nullable FKs); product behavior stays single-user until a later phase.*

---

## 4. Recommended tables and columns

Naming uses `financial_accounts` (product term) and `plaid_items` (Plaid “Item” = institution connection). All user-facing tables include `user_id` for RLS **and** nullable `household_id` for future sharing (§8).

### 4.1 `households` (future-ready, empty in v1)

| Column | Type | Notes |
|--------|------|--------|
| `id` | uuid PK | |
| `name` | text | |
| `created_at` | timestamptz | |

### 4.2 `household_members` (future-ready)

| Column | Type | Notes |
|--------|------|--------|
| `id` | uuid PK | |
| `household_id` | uuid FK → households | |
| `user_id` | uuid FK → auth.users | |
| `role` | text | `owner`, `member` |
| `created_at` | timestamptz | |

**Unique:** `(household_id, user_id)`

### 4.3 `plaid_items` (bank connection / Item)

| Column | Type | Notes |
|--------|------|--------|
| `id` | uuid PK | Internal RosiePlan ID |
| `user_id` | uuid NOT NULL | RLS owner (v1); later derive access via household |
| `household_id` | uuid NULL | Future shared connections |
| `plaid_item_id` | text NOT NULL | Plaid `item_id` |
| `plaid_institution_id` | text | |
| `institution_name` | text | Display |
| `status` | text NOT NULL | See enum below |
| `consent_expiration_time` | timestamptz NULL | When applicable |
| `transactions_cursor` | text NULL | Last successful `/transactions/sync` cursor |
| `last_successful_sync_at` | timestamptz NULL | |
| `last_sync_error` | text NULL | Sanitized message only |
| `last_sync_error_at` | timestamptz NULL | |
| `reauth_required_at` | timestamptz NULL | ITEM_LOGIN_REQUIRED, etc. |
| `disconnected_at` | timestamptz NULL | User or provider disconnect |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | |

**`status` enum (check constraint):**  
`active`, `pending_initial_sync`, `syncing`, `error`, `login_required`, `disconnected`, `revoked`

**Unique:** `(user_id, plaid_item_id)` — one row per Plaid Item per user (household migration may relax to `(household_id, plaid_item_id)`).

**Indexes:** `(user_id)`, `(status)`, `(household_id)` where not null.

**No access token on this table** (client-readable via RLS).

### 4.4 `plaid_item_secrets` (server-only token storage)

| Column | Type | Notes |
|--------|------|--------|
| `plaid_item_id` | uuid PK FK → plaid_items ON DELETE CASCADE | 1:1 |
| `access_token_ciphertext` | bytea NOT NULL | Encrypted at rest |
| `access_token_key_id` | text NOT NULL | KMS / Vault key version |
| `rotated_at` | timestamptz | |
| `created_at` | timestamptz | |

**RLS:** Enable RLS with **no policies** for `authenticated` (default deny).  
**Access:** Server-only Supabase **service role** or Supabase Vault + security definer functions — never returned to Next.js client bundles.

**Alternative (preferred on Supabase):** [Supabase Vault](https://supabase.com/docs/guides/database/vault) secret per item, referenced by `plaid_items.vault_secret_id` — same RLS posture.

### 4.5 `financial_accounts`

Unified register for manual and connected accounts.

| Column | Type | Notes |
|--------|------|--------|
| `id` | uuid PK | |
| `user_id` | uuid NOT NULL | |
| `household_id` | uuid NULL | |
| `name` | text NOT NULL | User label |
| `account_kind` | text NOT NULL | `checking`, `savings`, `credit_card`, `cash`, `other` |
| `source` | text NOT NULL | `manual`, `plaid` |
| `plaid_item_id` | uuid NULL FK → plaid_items | Set when `source = plaid` |
| `plaid_account_id` | text NULL | Plaid `account_id` |
| `official_name` | text NULL | From Plaid |
| `mask` | text NULL | Last 4 |
| `subtype` | text NULL | Plaid subtype (e.g. checking, paypal) |
| `iso_currency_code` | text DEFAULT `USD` | |
| `is_hidden` | boolean DEFAULT false | UI hide without deleting history |
| `linked_savings_account_id` | uuid NULL FK → savings_accounts | Optional map Plaid savings → RosiePlan envelope |
| `linked_loan_id` | uuid NULL FK → loans | Optional map credit account → debt record |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | |

**Unique (Plaid):** `(plaid_item_id, plaid_account_id)` WHERE `plaid_account_id IS NOT NULL`  
**Unique (manual):** No provider key — user may create multiple cash accounts; dedup is not required at account level.

**Indexes:** `(user_id)`, `(plaid_item_id)`, `(household_id)`.

**Cash App:** If Plaid exposes an account with institution/subtype indicating Cash App, store like any other Plaid account; gate UI on verified sandbox/prod institution list — no special schema required beyond `subtype` / `institution_name`.

### 4.6 `imported_transactions`

| Column | Type | Notes |
|--------|------|--------|
| `id` | uuid PK | |
| `user_id` | uuid NOT NULL | |
| `household_id` | uuid NULL | |
| `financial_account_id` | uuid NOT NULL FK → financial_accounts | |
| `provider` | text NOT NULL DEFAULT `plaid` | Extensibility |
| `external_transaction_id` | text NOT NULL | Plaid `transaction_id` |
| `pending_external_id` | text NULL | Plaid pending id if distinct |
| `pending_transaction_id` | uuid NULL FK → imported_transactions | Self-ref: posted row points to pending row |
| `amount` | numeric(14,2) NOT NULL | **Normalized** RosiePlan sign (§7) |
| `iso_currency_code` | text | |
| `transaction_date` | date NOT NULL | Posted or best-available date |
| `authorized_date` | date NULL | |
| `merchant_name` | text NULL | |
| `original_description` | text NOT NULL | Plaid `name` / original description |
| `is_pending` | boolean NOT NULL DEFAULT false | |
| `provider_removed` | boolean NOT NULL DEFAULT false | Soft-delete from sync |
| `provider_personal_finance_category` | jsonb NULL | Plaid PFC primary/detailed |
| `suggested_category_name` | text NULL | Mapped from PFC → user categories |
| `review_status` | text NOT NULL | See §5 |
| `is_excluded` | boolean NOT NULL DEFAULT false | Excluded from budgeting |
| `is_transfer` | boolean NOT NULL DEFAULT false | User or rule marked transfer |
| `transfer_pair_id` | uuid NULL | Links two legs of internal transfer |
| `matched_budget_item_id` | uuid NULL FK → budget_items | **Match** without new ledger row |
| `imported_at` | timestamptz NOT NULL DEFAULT now() | |
| `last_provider_modified_at` | timestamptz NULL | From Plaid `datetime` / version signals |
| `raw_provider_payload` | jsonb NULL | Truncated or full; restrict SELECT in RLS optional |
| `reviewed_at` | timestamptz NULL | |
| `reviewed_by_user_id` | uuid NULL FK → auth.users | Household attribution |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | |

**`review_status` enum:**  
`unreviewed`, `categorized`, `matched`, `split`, `transfer`, `excluded`, `committed`

- `committed` = allocations written to `budget_items` (if applicable).
- `excluded` mirrors `is_excluded`; keep status for inbox filtering.

**Unique (duplicate prevention):**  
`UNIQUE (financial_account_id, provider, external_transaction_id)`

**Partial unique for pending (optional):**  
`UNIQUE (financial_account_id, provider, pending_external_id)` WHERE `pending_external_id IS NOT NULL`

**Indexes:**

- `(user_id, review_status, transaction_date DESC)` — inbox
- `(financial_account_id, transaction_date DESC)`
- `(matched_budget_item_id)` where not null
- `(pending_transaction_id)` where not null
- GIN on `raw_provider_payload` **only if** needed for support tooling (prefer omitting from hot paths)

### 4.7 `imported_transaction_splits`

One bank transaction, many budget allocations (splits must sum to txn amount).

| Column | Type | Notes |
|--------|------|--------|
| `id` | uuid PK | |
| `user_id` | uuid NOT NULL | |
| `household_id` | uuid NULL | |
| `imported_transaction_id` | uuid NOT NULL FK → imported_transactions ON DELETE CASCADE | |
| `category_id` | uuid NULL FK → categories | Optional v1 |
| `category_name` | text NOT NULL | Matches ledger convention |
| `amount` | numeric(14,2) NOT NULL | Portion of txn; same sign as parent |
| `budget_item_id` | uuid NULL FK → budget_items | Set when committed |
| `sort_order` | smallint NOT NULL DEFAULT 0 | |
| `created_at` | timestamptz | |
| `created_by_user_id` | uuid NULL | Attribution |

**Check constraint:** Splits for a transaction must sum to parent `amount` — enforce in application transaction **and** optional deferred constraint trigger for DB safety.

**Unique:** `(imported_transaction_id, sort_order)` or single composite for idempotency on recommit.

### 4.8 `budget_items` extensions (minimal)

Add nullable columns on existing table (future migration):

| Column | Type | Notes |
|--------|------|--------|
| `imported_transaction_id` | uuid NULL FK → imported_transactions | When item created **from** import (1:1 simple case) |
| `imported_transaction_split_id` | uuid NULL FK → imported_transaction_splits | Preferred for split commits |
| `source` | text DEFAULT `manual` | `manual`, `bank_import` |

**Rules:**

- At most one of split vs direct txn link should be set.
- **Match** flow sets `imported_transactions.matched_budget_item_id` and does **not** create a new item.
- **Unique partial:** `UNIQUE (imported_transaction_split_id)` WHERE NOT NULL — prevents double-commit.

### 4.9 `plaid_webhook_events` (idempotency + audit)

| Column | Type | Notes |
|--------|------|--------|
| `id` | uuid PK | |
| `plaid_webhook_id` | text NULL | If Plaid supplies stable id; else hash |
| `idempotency_key` | text NOT NULL | `sha256(body)` or Plaid item_id + webhook_code + timestamp bucket |
| `plaid_item_id` | text NULL | Plaid item id string |
| `internal_plaid_item_id` | uuid NULL FK → plaid_items | Resolved after verify |
| `webhook_type` | text NOT NULL | |
| `webhook_code` | text NOT NULL | |
| `payload` | jsonb NOT NULL | |
| `received_at` | timestamptz NOT NULL DEFAULT now() | |
| `processed_at` | timestamptz NULL | |
| `processing_error` | text NULL | |

**Unique:** `(idempotency_key)`  
**No RLS for authenticated** — Edge/API route inserts via service role only.

### 4.10 `plaid_link_sessions` (optional, short-lived)

| Column | Type | Notes |
|--------|------|--------|
| `id` | uuid PK | |
| `user_id` | uuid | |
| `link_token` | text | Never store long-term; audit only |
| `expires_at` | timestamptz | |
| `created_at` | timestamptz | |

Used for debugging Link failures; tokens themselves are ephemeral.

---

## 5. Transaction review model

### 5.1 Inbox behavior

- New imports: `review_status = unreviewed`, `is_excluded = false`.
- **No writes to `budget_items`** during sync.
- Dashboard / print totals unchanged until user **commits** or **matches**.

### 5.2 User actions → state transitions

| Action | Import layer | Ledger |
|--------|--------------|--------|
| Accept suggested category | `categorized`, single split row | On commit → one `budget_item` |
| Change category | Update split / suggestion | Commit writes item |
| Split | `split`, N split rows, sum = amount | Commit → N items (or N splits linked to one item pattern — prefer **N items** for consistency with current ledger rows) |
| Match existing manual entry | `matched`, `matched_budget_item_id` set | No new item; optionally set manual item `paid`/actual from bank |
| Mark transfer | `transfer`, `is_transfer`, pair id | No expense/income; may link two txns |
| Exclude | `excluded`, `is_excluded` | None |

### 5.3 Commit to budget (server action)

1. Resolve `budget_id` from `transaction_date` → month key (existing `parseMonthKey` / budget ensure logic).
2. Validate splits sum to `amount`.
3. For each split (or whole txn if single category):
   - Insert `budget_item` with `actual_amount = abs(split.amount)`, `paid = true` when posted, `transaction_date`, `category`, `name` from merchant/description, `source = bank_import`, FK to split.
4. Set parent `review_status = committed`, `reviewed_at`, `reviewed_by_user_id`.
5. If loan/savings semantics detected, route through existing validation (`validateLoanFields`, savings direction) — **do not bypass** loan payment processing rules.

---

## 6. Ledger relationship recommendations

**Do create `budget_items` only after review (commit or match-update).**

| Pattern | Support | Mechanism |
|---------|---------|-----------|
| One import → one ledger row | Yes | Single split or direct `imported_transaction_id` on item |
| One import → many categories | Yes | `imported_transaction_splits` → multiple items on commit |
| One import → existing manual row | Yes | `matched_budget_item_id`; enforce `UNIQUE` on match target per txn |
| Prevent duplicate after import | Yes | DB unique on provider txn id; match UI; optional fingerprint **warning** only |
| Pending import → ledger | No | Wait until posted (or user override policy — default **no**) |

**Risks with current `budget_items` model:**

1. **Category as text** — splits must snapshot category name at commit time; renaming categories does not retroactively fix imported rows (same as today).
2. **`budget_amount` vs `actual_amount`** — bank commit typically sets `budget_amount = 0` or copies planned row when matched; product rule needed: matched row updates **actual** only.
3. **Month boundary** — txn date determines target budget; edits to date after commit may require moving items between `budget_id`s.
4. **Loan/savings side effects** — committing a txn that looks like a loan payment must go through `processBudgetItemLoanPayment` to avoid desync with `loans` / `loan_payments`.
5. **No native “transfer” type** on `budget_items` — internal transfers should stay in import layer (`is_transfer`) or create paired savings items with existing savings transfer mechanics.

---

## 7. Pending, posted, modified, removed

### 7.1 Amount sign normalization

Store amounts in **RosiePlan ledger convention**: expenses as positive outflows from cash perspective, income negative (or document single convention and map Plaid consistently in one module `lib/plaid/normalize-transaction.ts`). Credit accounts invert per Plaid docs — normalize using account_kind.

### 7.2 Pending → posted

Plaid may send pending txn with id `pending_*` later replaced by posted id.

**Strategy:**

1. Upsert pending row: `is_pending = true`, `external_transaction_id = plaid_id`.
2. On posted with `pending_transaction_id` link:
   - Insert/update posted row.
   - Set `pending_transaction_id` FK on posted → pending row.
   - Mark pending `provider_removed = true` or status `superseded` (optional column) — keep row for audit.
3. If amount/merchant changes on post, update posted row; if already `committed`, flag **needs_rereview** (optional column) or leave committed but surface “amount changed” banner — product choice: default **reopen to unreviewed** if delta ≠ 0.

### 7.3 Removed transactions

Sync marks `provider_removed = true`, excludes from inbox totals. If already committed, do **not** auto-delete `budget_items`; surface user action to unlink or adjust.

### 7.4 No pending data

Institution returns only posted: `is_pending = false` always; logic unchanged.

---

## 8. Household and envelope readiness

Add **`household_id` nullable** on: `plaid_items`, `financial_accounts`, `imported_transactions`, `imported_transaction_splits`, and eventually `budgets` / `budget_items`.

**Do not** rely on `user_id` alone long-term for shared data — when households ship, RLS becomes:

```sql
household_id IN (
  SELECT household_id FROM household_members WHERE user_id = auth.uid()
)
OR user_id = auth.uid()  -- transitional
```

**Attribution:** `reviewed_by_user_id`, `created_by_user_id` on splits — required for spouse audit trails.

**Envelopes (future):** Keep `financial_accounts` (real-world money) separate from **envelope / savings goal** (`savings_accounts`). Plaid savings maps via `linked_savings_account_id`; budget envelope splits remain on `budget_items`.

**Hard to change later if omitted:** household_id on connections and imports, attribution user ids, separating provider account from envelope account.

---

## 9. Security audit

| Area | Requirement |
|------|-------------|
| RLS | All new user tables: SELECT/INSERT/UPDATE/DELETE scoped to owner (v1 `user_id`); secrets/webhooks deny authenticated. |
| Plaid calls | Only in Server Actions, Route Handlers, or background workers using service role + ownership pre-check via user-scoped query. |
| Tokens | Encrypt at rest; decrypt only in server process; rotate on ITEM login update; delete on disconnect. |
| Link token | Created server-side; returned once to client for Link UI; short TTL. |
| Public token exchange | Server-only route: `public_token` → access_token, store ciphertext, never log token. |
| Webhooks | Verify `Plaid-Verification` JWT ([webhook verification](https://plaid.com/docs/api/webhooks/webhook-verification/)); reject unsigned. |
| Webhook idempotency | Insert `plaid_webhook_events` with unique key before processing; skip duplicates. |
| Ownership | Every sync/review action: resolve `plaid_item` / `financial_account` / `imported_transaction` with `user_id = auth.uid()` (or household policy). |
| Logs | Never log access tokens, public tokens, or full webhook payloads in production; use structured ids. |
| Client | Plaid Link runs in browser with **link_token** only; no secret in env exposed as `NEXT_PUBLIC_*` except Link env if required by Plaid docs. |
| Raw payload | Optional column; consider excluding from default SELECT policies for mobile clients. |

**Service role:** Introduce `lib/supabase/service.ts` used **only** in API routes / jobs after auth verification — mirror pattern in `getAuthenticatedClient()` ownership helpers in `app/dashboard/actions.ts`.

---

## 10. Server routes and actions

| Endpoint / action | Purpose |
|-------------------|---------|
| `POST /api/plaid/link-token` | Create Link token (sandbox/prod env) for current user |
| `POST /api/plaid/exchange-public-token` | Exchange public_token, create `plaid_items`, store secret, enqueue initial sync |
| `POST /api/plaid/webhook` | Verify signature, idempotent enqueue, respond 200 quickly |
| `POST /api/plaid/sync` (internal/cron) | `/transactions/sync` per item with cursor |
| `app/dashboard/accounts/actions.ts` | CRUD manual `financial_accounts`, disconnect Plaid item |
| `app/dashboard/transactions/actions.ts` | Review, split, match, exclude, commit |
| `app/dashboard/transactions/page.tsx` | Review inbox UI |

Cron: Vercel cron or Supabase pg_cron invoking sync for stale items (`last_successful_sync_at` > 6h) plus webhook-driven sync.

---

## 11. Flows

### 11.1 Plaid Link (client + server)

```mermaid
sequenceDiagram
  participant User
  participant Browser
  participant NextServer
  participant Plaid
  participant Supabase

  User->>Browser: Connect bank
  Browser->>NextServer: POST link-token
  NextServer->>Plaid: linkTokenCreate
  Plaid-->>NextServer: link_token
  NextServer-->>Browser: link_token
  Browser->>Plaid: Plaid Link UI
  Plaid-->>Browser: public_token + metadata
  Browser->>NextServer: exchange-public-token
  NextServer->>Plaid: itemPublicTokenExchange
  Plaid-->>NextServer: access_token
  NextServer->>Supabase: insert plaid_items + encrypt token
  NextServer->>Plaid: accountsGet + initial transactionsSync
  NextServer->>Supabase: upsert financial_accounts + imported_transactions
  NextServer-->>Browser: success (no access_token)
```

### 11.2 Public token exchange

- Validate session.
- Exchange token; persist Item id + institution metadata.
- Fetch accounts; upsert `financial_accounts` (`source = plaid`).
- Run initial `/transactions/sync` loop until `has_more = false`; store cursor on `plaid_items`.
- Set `status = active`, `last_successful_sync_at`.

### 11.3 Transaction sync

- Load decrypted access token (service role).
- Call `/transactions/sync` with stored cursor.
- For each added/modified/removed:
  - Map to `financial_account_id` via `plaid_account_id`.
  - Upsert `imported_transactions` on unique key.
  - Apply pending/posted linking (§7).
- Update cursor + timestamps; on `ITEM_LOGIN_REQUIRED`, set `status = login_required`.

### 11.4 Webhook flow

1. Verify JWT.
2. Compute idempotency key → insert event; exit if duplicate.
3. Dispatch: `SYNC_UPDATES_AVAILABLE` → queue sync job; `ITEM` errors → update `plaid_items.status`.
4. Mark `processed_at`.

### 11.5 Transaction review flow

1. User opens inbox filtered `review_status = unreviewed`.
2. Accept / edit category → update splits locally or server.
3. **Commit** → create `budget_items`, set `committed`.
4. **Match** → search manual items by date/amount/fingerprint suggestion; set `matched_budget_item_id`.

### 11.6 Matching and splits

- **Split validation:** `sum(split.amount) === transaction.amount` (signed).
- **Match validation:** matched item same month (or warn), amount compatible within tolerance (configurable cents).
- **Duplicate prevention:** unique provider id; second commit blocked by unique on `imported_transaction_split_id`.

---

## 12. Duplicate prevention strategy

| Layer | Mechanism |
|-------|-----------|
| Database | `UNIQUE (financial_account_id, provider, external_transaction_id)` |
| Sync | Upsert on conflict; update modified fields |
| Pending/posted | Link rows; do not create second posted row without updating pending |
| Manual vs import | Match flow; optional `budget_items.imported_transaction_id` unique partial |
| Client | Optimistic UI only; never rely on client for dedup |

---

## 13. Implementation phases

### Phase 0 — Design sign-off (this document)

- **Tests:** N/A  
- **Files:** `docs/bank-integration-plaid-architecture.md`

### Phase 1 — Schema + manual accounts

- Migrations: `financial_accounts` (manual only), RLS, indexes.  
- UI: list/create/edit manual accounts (cash, checking).  
- **Tests:** RLS policy tests (SQL or integration), account CRUD server action tests.  
- **Files:** `supabase/migrations/*_financial_accounts.sql`, `lib/types/financial-account.ts`, `app/dashboard/accounts/*`, `components/financial-accounts-*`

### Phase 2 — Import layer without Plaid

- Migrations: `imported_transactions`, splits, review statuses.  
- Manual CSV/mock import for dev.  
- **Tests:** unique constraint violation, split sum validation, review state machine.  
- **Files:** `lib/transactions/*`, `app/dashboard/transactions/*`

### Phase 3 — Plaid Sandbox connectivity

- Env vars (server only): `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV=sandbox`.  
- `plaid_items`, `plaid_item_secrets`, link + exchange routes.  
- **Tests:** mock Plaid SDK; exchange handler stores no token in response; ownership checks.  
- **Files:** `lib/plaid/client.ts`, `app/api/plaid/link-token/route.ts`, `app/api/plaid/exchange-public-token/route.ts`, `components/plaid-link-button.tsx`

### Phase 4 — Transaction sync

- Cursor sync job, account mapping, normalization.  
- **Tests:** fixture JSON for added/modified/removed; pending→posted merge; idempotent upsert.  
- **Files:** `lib/plaid/sync-transactions.ts`, `app/api/plaid/sync/route.ts`

### Phase 5 — Review UI + commit to ledger

- Inbox, split editor, category suggestions from PFC.  
- Commit action creates `budget_items` with FKs.  
- **Tests:** commit does not run on import; split Walmart example; month assignment.  
- **Files:** extend `app/dashboard/actions.ts` or new `transactions/actions.ts`, `components/transaction-review-*`

### Phase 6 — Match + transfer + exclude

- Match to existing `budget_items`; transfer pairing; exclude.  
- **Tests:** match prevents duplicate item; transfer excludes from category totals.  

### Phase 7 — Webhooks + reauth

- Webhook route, idempotency table, ITEM_LOGIN_REQUIRED UX (update mode Link).  
- **Tests:** duplicate webhook ignored; invalid signature rejected.  
- **Files:** `app/api/plaid/webhook/route.ts`

### Phase 8 — Household schema placeholders

- Add nullable `household_id` + attribution columns; document RLS migration plan.  
- **Tests:** ensure v1 single-user behavior unchanged when `household_id` is null.

### Phase 9 — Production hardening

- Rate limits, sync backoff, payload retention policy, monitoring.  
- **Tests:** load test sync loop; secret rotation procedure checklist.

---

## 14. Open product decisions (non-blocking)

1. **Matched row behavior:** Update `actual_amount` and `paid` only vs. also adjust `name`/`category`.  
2. **Reopen on posted amount change** after commit: auto vs. manual.  
3. **Merge `savings_accounts` with Plaid savings** vs. link only — recommend **link** via `linked_savings_account_id`.  
4. **Migrate `budget_items.category` to `category_id` FK** — parallel track; splits should store both during transition.

---

## 15. Files likely added or changed (summary)

| Area | New / modified |
|------|----------------|
| Docs | `docs/bank-integration-plaid-architecture.md` |
| Migrations | `supabase/migrations/*financial*`, `*plaid*`, `*imported_transaction*` |
| Plaid | `lib/plaid/client.ts`, `normalize-transaction.ts`, `sync-transactions.ts`, `map-categories.ts` |
| API | `app/api/plaid/link-token/route.ts`, `exchange-public-token/route.ts`, `webhook/route.ts`, `sync/route.ts` |
| Dashboard | `app/dashboard/accounts/`, `app/dashboard/transactions/` |
| Components | `plaid-link-button.tsx`, `transaction-inbox.tsx`, `transaction-split-editor.tsx` |
| Types | `lib/types/financial-account.ts`, `lib/types/imported-transaction.ts` |
| Supabase | `lib/supabase/service.ts` (service role, guarded) |
| Existing | `app/dashboard/actions.ts` (commit hooks), `lib/budget/utils.ts` (month resolution), `components/dashboard-nav.tsx` (nav links), print queries (exclude unreviewed imports) |

---

## 16. Test matrix (by phase)

| Phase | Required tests |
|-------|----------------|
| 1 | Account RLS denies cross-user access; manual account CRUD |
| 2 | UNIQUE external id; split sum constraint; status transitions |
| 3 | Exchange returns no secret; link-token requires auth |
| 4 | Sync idempotency; pending/posted; removed flag |
| 5 | Commit creates items; import alone does not; cents amounts |
| 6 | Match uniqueness; exclude removes from budget rollups |
| 7 | Webhook signature + idempotency |
| 8 | Null household_id regression suite |

Use **Vitest** for pure logic (normalization, split sum, idempotency keys) and **integration tests** with Supabase local / mocked client for RLS and upsert behavior — consistent with `lib/loans/update-loan.test.ts` and component tests in `components/`.

---

BANK ARCHITECTURE READY FOR REVIEW
