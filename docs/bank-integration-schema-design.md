# RosiePlan Bank Integration — Migration-Ready Schema Design

**Companion to:** [`bank-integration-plaid-architecture.md`](./bank-integration-plaid-architecture.md)  
**Status:** Design only — no migrations applied, no Plaid SDK, no application code changes.

This document resolves ownership, secrets, amount semantics, dual lifecycles, ledger disposition invariants, splits, pending/posted merges, raw payload policy, full table definitions, `budget_items` integration, migration order, and test plans.

---

## 1. Ownership model

### 1.1 Rule (v1 and transitional)

Every bank-integration row carries:

| Column | Purpose |
|--------|---------|
| `user_id` | **Primary owner** — the user who created the row or connected the institution (always NOT NULL). |
| `household_id` | **Optional shared scope** — when NULL, row is **personal** to `user_id` only. |

**Access is never inferred from `household_id IS NULL`.** Null means “not shared,” not “accessible to everyone.”

### 1.2 RLS helper (create in first bank migration)

```sql
-- Returns true when the current authenticated user may read/write this row.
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
  select
    row_user_id = (select auth.uid())
    or (
      row_household_id is not null
      and exists (
        select 1
        from public.household_members hm
        where hm.household_id = row_household_id
          and hm.user_id = (select auth.uid())
      )
    );
$$;
```

**Pre-household behavior:** `household_members` does not exist yet → the `OR` branch is dead code until that table is created. Policies use only `row_user_id = (select auth.uid())` in migration A, then switch to `user_can_access_bank_row(user_id, household_id)` in a later household migration without changing column shapes.

**Recommended v1 policy template (personal-only):**

```sql
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));
```

**Post-household policy template:**

```sql
using (public.user_can_access_bank_row(user_id, household_id))
with check (
  public.user_can_access_bank_row(user_id, household_id)
  and (household_id is null or user_id = (select auth.uid())) -- creator remains on shared rows
);
```

Adjust `with check` when product allows any household member to insert shared rows.

### 1.3 Denormalized `user_id` on child rows

`imported_transactions` and `imported_transaction_splits` **duplicate** `user_id` (and optional `household_id`) even though `financial_account_id` implies ownership. This keeps RLS fast and consistent with `budget_items.user_id` today. Application logic must set child `user_id` / `household_id` from parent account on insert (trigger or server action).

### 1.4 Transition strategy (before households)

| Stage | Schema | RLS | Product |
|-------|--------|-----|---------|
| **A–G** | `household_id uuid NULL` on bank tables; **no FK** to `households` yet | `user_id = auth.uid()` only | Single-user |
| **H+ households** | Add `households`, `household_members`; add FK `household_id → households` | Replace policies with `user_can_access_bank_row` | Shared connections optional |
| **Data migration** | User opts in: set `household_id` on selected `plaid_items` + cascade update children | — | Spouse sees shared accounts |

**Do not** leave rows with `household_id` set before `household_members` exists.

### 1.5 Service / sync identity

Background sync runs with **service role** after verifying the requesting user owns the `plaid_items` row (user-scoped query). Sync writes use service role + explicit `user_id` on upserts — RLS bypassed only in controlled server code, same pattern as recommended for Vault token reads.

---

## 2. Secret storage (concrete choice)

**Recommendation: Supabase Vault** for Plaid `access_token` storage.

Plaintext tokens **must not** appear in `plaid_items` or any table with authenticated SELECT policies.

### 2.1 Mechanism

1. Enable extension `supabase_vault` (Supabase-managed Vault).
2. On public-token exchange (server, service role):
   - Insert `plaid_items` row (no token column).
   - Call `vault.create_secret(access_token, name, description)` → returns `secret` UUID.
   - Store **`plaid_items.access_token_vault_id uuid NOT NULL`** (internal reference only).
3. Token retrieval:
   - SQL function `internal.get_plaid_access_token(p_plaid_item_row_id uuid)` **SECURITY DEFINER**, `SET search_path = vault, public`.
   - **`REVOKE ALL ON FUNCTION ... FROM PUBLIC, authenticated, anon`**
   - **`GRANT EXECUTE TO service_role`** (or a dedicated `plaid_sync` DB role used only from server).
4. On Item removal / disconnect: `vault.delete_secret(access_token_vault_id)` and null or delete reference.

### 2.2 Why not `plaid_item_secrets` bytea table?

Application-managed encryption adds key rotation, KMS wiring, and audit burden. Vault is the Supabase-native fit. If Vault is unavailable in an environment, fallback is a **`plaid_item_secrets`** table with RLS enabled and **zero policies** (same as webhook table), ciphertext only, service role INSERT/SELECT — documented as Plan B in migration comments only.

### 2.3 Client exposure

- Authenticated users may SELECT `plaid_items` **excluding** any token material; `access_token_vault_id` may be omitted from PostgREST grants via column-level privilege or a `plaid_items_safe` view without vault id for client queries (optional hardening).

---

## 3. Canonical amount convention

### 3.1 Internal sign (single convention)

**`imported_transactions.amount` and split amounts use RosiePlan budget cash impact:**

| Sign | Meaning | Maps to `budget_items.type` |
|------|---------|------------------------------|
| **Positive** | Outflow / spend (reduces cash or increases spending) | `expense`, `bill` |
| **Negative** | Inflow (increases cash) | `income` |

**Magnitude** is always stored in **dollars** with **2 decimal places** (`numeric(14,2)`).  
**Ledger commit** sets `budget_items.actual_amount = abs(amount)` (always non-negative in ledger) and sets `type` from sign (and user override).

### 3.2 By transaction kind

| Kind | Canonical `amount` | Notes |
|------|-------------------|--------|
| Checking/savings **debit** (purchase) | **+** | Money out |
| Checking/savings **credit** (deposit, payroll) | **−** | Income |
| **Refund** (money back on checking) | **−** | Or match as negative expense; treat as income-like inflow |
| **Credit card purchase** | **+** | Spend (liability up → expense) |
| **Credit card payment** (from checking) | **Transfer** | Not a single-sided expense; disposition `transfer`, pair legs |
| **Credit card payment received** (on card account) | **Transfer** | Paired with checking leg |
| **Internal transfer** | **±** per leg | Same absolute amount; opposite signs across accounts |
| **Cash manual account** | Same rules | Manual entry uses same sign rules |

### 3.3 Plaid → RosiePlan conversion

Implement in `lib/plaid/normalize-transaction.ts` (future code). Rules:

**Depository (`checking`, `savings`, `cash`):**

- Plaid `amount`: positive = money **out**, negative = money **in** (Plaid standard).
- **RosiePlan `amount` = Plaid `amount`** (same sign — already matches §3.1).

**Credit (`credit_card`):**

- Plaid positive = purchase (balance increases) → RosiePlan **+** (expense).
- Plaid negative = payment/credit to card → if categorized as transfer, disposition `transfer`; else **−** (rare income-like credit).

**Refunds:**

- Depository: Plaid negative on original merchant → RosiePlan **−**; review may categorize as expense offset (still − inflow) or match original purchase.

**Pending vs posted:**

- Normalize **posted** amounts; when pending merges to posted, **replace** amount on the surviving row (see §7).

---

## 4. Separate lifecycles (provider vs review)

Do **not** combine provider state and user workflow in one column.

### 4.1 Provider lifecycle — `provider_lifecycle`

| Value | Meaning |
|-------|---------|
| `pending` | Institution shows transaction as pending |
| `posted` | Settled / posted |
| `removed` | Provider removed transaction (sync tombstone) |

**Column:** `provider_lifecycle text NOT NULL DEFAULT 'posted'`  
**Check:** `provider_lifecycle IN ('pending', 'posted', 'removed')`

**Deprecated in schema:** `is_pending`, `provider_removed` booleans — replaced by this enum.

### 4.2 User review lifecycle — `review_status`

| Value | Meaning |
|-------|---------|
| `unreviewed` | In inbox |
| `categorized` | Category chosen, not yet committed |
| `matched` | Linked to existing `budget_item` |
| `split` | Split lines defined, not committed |
| `transfer` | Marked transfer (pair may exist) |
| `excluded` | Out of budget |
| `committed` | Ledger impact finalized (new item(s) or match finalized) |

**Column:** `review_status text NOT NULL DEFAULT 'unreviewed'`  
**Check:** values as above.

### 4.3 Final ledger disposition — `ledger_disposition`

Separate from review workflow — encodes **terminal accounting outcome** (prevents duplicate posting):

| Value | Meaning |
|-------|---------|
| `none` | No ledger outcome yet |
| `matched` | Exactly one existing `budget_item` linked |
| `committed_single` | Exactly one new `budget_item` |
| `committed_split` | Multiple `budget_item` rows via splits |
| `transfer` | Transfer handling (no expense/income commit) |
| `excluded` | Excluded from budget |

**Check constraint bundle (see §5)** ties disposition to FKs.

---

## 5. Final transaction disposition (constraints + service logic)

### 5.1 Mutual exclusivity

At most **one** terminal disposition per `imported_transactions` row. Service layer sets disposition atomically with links.

**Database enforcement:**

```sql
-- ledger_disposition check
ledger_disposition in (
  'none', 'matched', 'committed_single', 'committed_split', 'transfer', 'excluded'
)

-- When none: no ledger FKs
-- When matched: matched_budget_item_id IS NOT NULL, no committed budget_items from this import
-- When committed_single: exactly one budget_item with imported_transaction_id = id
-- When committed_split: all splits have budget_item_id, parent has no matched_budget_item_id
-- When transfer: transfer_pair_id IS NOT NULL (or self disposition transfer without pair for half-open transfer)
-- When excluded: review_status = 'excluded'
```

**Partial unique indexes (duplicate posting prevention):**

```sql
-- One import → at most one matched budget item
create unique index imported_transactions_matched_budget_item_uidx
  on public.imported_transactions (matched_budget_item_id)
  where matched_budget_item_id is not null;

-- One import → at most one direct commit row (non-split)
create unique index budget_items_imported_transaction_uidx
  on public.budget_items (imported_transaction_id)
  where imported_transaction_id is not null;

-- One split → at most one budget item
create unique index budget_items_imported_split_uidx
  on public.budget_items (imported_transaction_split_id)
  where imported_transaction_split_id is not null;

-- Provider dedup
create unique index imported_transactions_provider_uidx
  on public.imported_transactions (financial_account_id, provider, external_transaction_id);
```

**Commit idempotency:** Server action checks `ledger_disposition = 'none'` (or allows retry only if prior transaction rolled back). Second commit hits unique indexes and fails.

### 5.2 Recommended junction — `imported_transaction_ledger_links`

Audit trail for matches and commits (optional but recommended):

| Column | Type |
|--------|------|
| `id` | uuid PK |
| `user_id` | uuid NOT NULL |
| `household_id` | uuid NULL |
| `imported_transaction_id` | uuid NOT NULL FK → imported_transactions |
| `budget_item_id` | uuid NOT NULL FK → budget_items |
| `imported_transaction_split_id` | uuid NULL FK → splits |
| `link_kind` | text NOT NULL — `match`, `commit_single`, `commit_split` |
| `created_at` | timestamptz DEFAULT now() |
| `created_by_user_id` | uuid NULL |

**Unique:** `(imported_transaction_id, budget_item_id, link_kind)`  
**RLS:** same as parent transaction.

---

## 6. Transaction splits

### 6.1 Table

See §9 — `imported_transaction_splits`.

### 6.2 Precision and rounding

- Storage: `numeric(14,2) NOT NULL`.
- Split amounts use **same sign** as parent `imported_transactions.amount`.
- **Validation:** `sum(split.amount)::numeric(14,2) = parent.amount::numeric(14,2)` exactly.
- **UI rounding:** When user enters percentages, compute lines 1..n-1 with `round half up` to cents; **last line = parent.amount − sum(previous)** (penny correction).

### 6.3 Atomic validation (database)

Deferred constraint trigger on `imported_transaction_splits`:

```sql
-- AFTER INSERT OR UPDATE OR DELETE, deferrable initially deferred
-- Raises if sum(split.amount) <> parent.amount for that imported_transaction_id
```

Plus commit RPC / server transaction:

1. `SELECT ... FOR UPDATE` on `imported_transactions` where `id = ?`.
2. Verify `ledger_disposition = 'none'` and `provider_lifecycle = 'posted'` (default policy: no commit while pending).
3. Verify split sum.
4. Insert `budget_items` + update splits + set disposition + insert ledger_links.
5. `COMMIT`.

---

## 7. Pending-to-posted handling

### 7.1 Identity columns

| Column | Purpose |
|--------|---------|
| `external_transaction_id` | Provider id for **this** row (pending id or posted id) |
| `provider_pending_transaction_id` | Plaid pending id when distinct from posted id |
| `supersedes_imported_transaction_id` | uuid FK → self: **posted row** points to **pending row** it replaces |
| `superseded_by_imported_transaction_id` | uuid FK → self: pending row points to posted successor |

Only one **active** inbox row per logical transaction: pending row with `superseded_by_imported_transaction_id IS NULL` OR posted row without being superseded.

### 7.2 Sync algorithm (posted replacement)

1. **Insert pending:** `provider_lifecycle = 'pending'`, upsert on `(financial_account_id, provider, external_transaction_id)`.
2. **Posted arrives** with link to pending id:
   - Upsert **posted** row with new `external_transaction_id`.
   - Set `supersedes_imported_transaction_id = pending.id`.
   - Set pending.`superseded_by_imported_transaction_id = posted.id`, pending.`provider_lifecycle = 'removed'` (or keep `posted` with superseded flag — prefer **`provider_lifecycle = 'removed'`** on pending with `removal_reason = 'superseded_by_posted'`).
3. **Inbox query:** `WHERE superseded_by_imported_transaction_id IS NULL AND provider_lifecycle != 'removed'`.

### 7.3 Amount or merchant change on post

- Update **posted** row fields.
- If pending had `review_status != 'unreviewed'` and **amount unchanged**, copy `review_status`, splits, and category to posted (preserve work).
- If **amount changed**, set posted `review_status = 'unreviewed'`, clear splits, set `ledger_disposition = 'none'` (pending disposition not copied).
- If pending was **committed** (edge: committed while still pending — disallowed by default): if policy allows commit only when `posted`, this case is rare; else flag `needs_user_attention = true` on posted row.

### 7.4 Institutions without pending data

- All rows `provider_lifecycle = 'posted'` on first sight.
- No supersede logic.

### 7.5 Double-counting prevention

- Unique on `external_transaction_id` per account.
- Pending tombstone when superseded; do not commit both.
- Ledger disposition only on **surviving** posted row.

### 7.6 Column `removal_reason`

`text NULL` — values: `provider_removed`, `superseded_by_posted`, `duplicate_merge`.

---

## 8. Raw provider data

### 8.1 Storage

**Separate table** (not on hot inbox row):

**`imported_transaction_provider_payloads`**

| Column | Type |
|--------|------|
| `imported_transaction_id` | uuid PK FK → imported_transactions ON DELETE CASCADE |
| `provider` | text NOT NULL |
| `payload` | jsonb NOT NULL |
| `payload_sha256` | text NOT NULL |
| `received_at` | timestamptz DEFAULT now() |
| `redacted` | boolean DEFAULT false |

### 8.2 Who can read

| Role | Access |
|------|--------|
| `authenticated` | **No policy** (default deny) |
| `service_role` | Full (sync/debug) |
| Optional support | SECURITY DEFINER RPC with admin flag (future) |

Client inbox reads normalized columns on `imported_transactions` only.

### 8.3 Redaction (before insert)

Strip or never store:

- `access_token`, account numbers, full counterparty account/routing
- PII beyond merchant name (email, phone, full address if present)
- Plaid internal credentials

Keep: transaction ids, amounts, dates, merchant, category, pending id, account id (Plaid), name field.

### 8.4 Retention

- **Production:** 90-day rolling delete via scheduled job on payloads; normalized row retained.
- **Sandbox/dev:** 30 days.
- **Why needed:** Reconcile sync bugs, pending/posted disputes, support without re-calling Plaid.

---

## 9. Table definitions (migration-ready)

Types use PostgreSQL. All timestamptz columns NOT NULL with `DEFAULT now()` unless noted.

### 9.1 `financial_accounts`

| Column | Type | Null | Default | FK / notes |
|--------|------|------|---------|------------|
| `id` | uuid | NO | `gen_random_uuid()` | PK |
| `user_id` | uuid | NO | — | → `auth.users(id)` ON DELETE CASCADE |
| `household_id` | uuid | YES | NULL | → `households(id)` when table exists |
| `name` | text | NO | — | Display name |
| `account_kind` | text | NO | — | CHECK: checking, savings, credit_card, cash, other |
| `source` | text | NO | — | CHECK: manual, plaid |
| `plaid_item_id` | uuid | YES | NULL | → `plaid_items(id)` ON DELETE SET NULL |
| `plaid_account_id` | text | YES | NULL | Plaid account_id |
| `official_name` | text | YES | NULL | |
| `mask` | text | YES | NULL | |
| `subtype` | text | YES | NULL | |
| `iso_currency_code` | text | NO | `'USD'` | |
| `is_hidden` | boolean | NO | `false` | |
| `linked_savings_account_id` | uuid | YES | NULL | → `savings_accounts(id)` ON DELETE SET NULL |
| `linked_loan_id` | uuid | YES | NULL | → `loans(id)` ON DELETE SET NULL |
| `created_at` | timestamptz | NO | `now()` | |
| `updated_at` | timestamptz | NO | `now()` | |

**Checks:**

```sql
(source = 'manual' and plaid_item_id is null and plaid_account_id is null)
or (source = 'plaid' and plaid_item_id is not null and plaid_account_id is not null)
```

**Uniques:**

```sql
unique (plaid_item_id, plaid_account_id) -- partial where plaid_account_id is not null
```

**Indexes:** `(user_id)`, `(plaid_item_id)`, `(household_id)` WHERE household_id IS NOT NULL

**RLS:** ENABLE; policies §1.2 v1 personal-only on `user_id`.

---

### 9.2 `plaid_items`

| Column | Type | Null | Default | FK |
|--------|------|------|---------|-----|
| `id` | uuid | NO | gen_random_uuid() | PK |
| `user_id` | uuid | NO | — | auth.users CASCADE |
| `household_id` | uuid | YES | NULL | households (later) |
| `plaid_item_id` | text | NO | — | Plaid item_id |
| `plaid_institution_id` | text | YES | NULL | |
| `institution_name` | text | YES | NULL | |
| `connection_status` | text | NO | `'pending_initial_sync'` | CHECK: pending_initial_sync, active, syncing, error, login_required, disconnected, revoked |
| `access_token_vault_id` | uuid | NO | — | Vault secret id (no FK to user table) |
| `consent_expiration_time` | timestamptz | YES | NULL | |
| `transactions_cursor` | text | YES | NULL | |
| `last_successful_sync_at` | timestamptz | YES | NULL | |
| `last_sync_error` | text | YES | NULL | Sanitized |
| `last_sync_error_at` | timestamptz | YES | NULL | |
| `reauth_required_at` | timestamptz | YES | NULL | |
| `disconnected_at` | timestamptz | YES | NULL | |
| `created_at` | timestamptz | NO | now() | |
| `updated_at` | timestamptz | NO | now() | |

**Unique:** `(user_id, plaid_item_id)`

**Indexes:** `(user_id)`, `(connection_status)`, `(household_id)` WHERE NOT NULL

**RLS:** authenticated SELECT/UPDATE/DELETE own rows; INSERT with `user_id = auth.uid()`. **Never expose `access_token_vault_id` in client-facing views** (optional view without column).

**Note:** Renamed `status` → `connection_status` to avoid confusion with transaction statuses.

---

### 9.3 Secure token storage reference

No separate secrets table when using Vault. Document in migration:

```sql
comment on column public.plaid_items.access_token_vault_id is
  'UUID from vault.secrets; read via service_role-only SECURITY DEFINER function';
```

Plan B table `plaid_item_secrets` (only if Vault unavailable): PK `plaid_item_id`, `ciphertext bytea`, RLS enabled, no policies.

---

### 9.4 `imported_transactions`

| Column | Type | Null | Default |
|--------|------|------|---------|
| `id` | uuid | NO | gen_random_uuid() |
| `user_id` | uuid | NO | — |
| `household_id` | uuid | YES | NULL |
| `financial_account_id` | uuid | NO | FK financial_accounts |
| `provider` | text | NO | `'plaid'` |
| `external_transaction_id` | text | NO | — |
| `provider_pending_transaction_id` | text | YES | NULL |
| `supersedes_imported_transaction_id` | uuid | YES | FK imported_transactions |
| `superseded_by_imported_transaction_id` | uuid | YES | FK imported_transactions |
| `amount` | numeric(14,2) | NO | — |
| `iso_currency_code` | text | NO | `'USD'` |
| `transaction_date` | date | NO | — |
| `authorized_date` | date | YES | NULL |
| `merchant_name` | text | YES | NULL |
| `original_description` | text | NO | — |
| `provider_lifecycle` | text | NO | `'posted'` |
| `removal_reason` | text | YES | NULL |
| `provider_personal_finance_category` | jsonb | YES | NULL |
| `suggested_category_name` | text | YES | NULL |
| `review_status` | text | NO | `'unreviewed'` |
| `ledger_disposition` | text | NO | `'none'` |
| `matched_budget_item_id` | uuid | YES | FK budget_items ON DELETE SET NULL |
| `transfer_pair_id` | uuid | YES | NULL | Shared uuid across two txn rows |
| `imported_at` | timestamptz | NO | now() |
| `last_provider_modified_at` | timestamptz | YES | NULL |
| `reviewed_at` | timestamptz | YES | NULL |
| `reviewed_by_user_id` | uuid | YES | FK auth.users |
| `needs_user_attention` | boolean | NO | false |
| `created_at` | timestamptz | NO | now() |
| `updated_at` | timestamptz | NO | now() |

**Checks:**

```sql
provider_lifecycle in ('pending','posted','removed')
review_status in ('unreviewed','categorized','matched','split','transfer','excluded','committed')
ledger_disposition in ('none','matched','committed_single','committed_split','transfer','excluded')
provider in ('plaid','fixture','manual_import')
-- disposition ↔ FK consistency (simplified; expand in migration):
(ledger_disposition <> 'matched' or matched_budget_item_id is not null)
(ledger_disposition <> 'excluded' or review_status = 'excluded')
```

**Uniques / indexes:** §5.1, plus `(user_id, review_status, transaction_date DESC)`, `(financial_account_id, transaction_date DESC)`

**RLS:** `user_id = auth.uid()` (v1).

---

### 9.5 `imported_transaction_splits`

| Column | Type | Null | Default |
|--------|------|------|---------|
| `id` | uuid | NO | gen_random_uuid() |
| `user_id` | uuid | NO | — |
| `household_id` | uuid | YES | NULL |
| `imported_transaction_id` | uuid | NO | FK CASCADE |
| `category_id` | uuid | YES | FK categories |
| `category_name` | text | NO | — |
| `amount` | numeric(14,2) | NO | — |
| `budget_item_id` | uuid | YES | FK budget_items |
| `sort_order` | smallint | NO | 0 |
| `created_at` | timestamptz | NO | now() |
| `created_by_user_id` | uuid | YES | — |

**Unique:** `(imported_transaction_id, sort_order)`

**Trigger:** deferred split-sum validation (§6.3)

**RLS:** `user_id = auth.uid()` (v1)

---

### 9.6 `imported_transaction_ledger_links`

Defined in §5.2 — create with bank schema or phase E.

---

### 9.7 `imported_transaction_provider_payloads`

Defined in §8.1 — RLS default deny.

---

### 9.8 `plaid_webhook_events`

| Column | Type | Null | Default |
|--------|------|------|---------|
| `id` | uuid | NO | gen_random_uuid() |
| `idempotency_key` | text | NO | — |
| `plaid_item_id` | text | YES | Plaid string id |
| `internal_plaid_item_id` | uuid | YES | FK plaid_items |
| `webhook_type` | text | NO | — |
| `webhook_code` | text | NO | — |
| `payload` | jsonb | NO | — |
| `received_at` | timestamptz | NO | now() |
| `processed_at` | timestamptz | YES | NULL |
| `processing_error` | text | YES | NULL |

**Unique:** `(idempotency_key)`

**RLS:** enabled, no authenticated policies.

---

### 9.9 `imported_transaction_sync_events` (provider audit)

| Column | Type | Null | Default |
|--------|------|------|---------|
| `id` | uuid | NO | gen_random_uuid() |
| `imported_transaction_id` | uuid | NO | FK CASCADE |
| `event_kind` | text | NO | upserted, modified, removed, superseded |
| `provider_lifecycle_before` | text | YES | |
| `provider_lifecycle_after` | text | YES | |
| `amount_before` | numeric(14,2) | YES | |
| `amount_after` | numeric(14,2) | YES | |
| `occurred_at` | timestamptz | NO | now() |
| `sync_batch_id` | uuid | YES | Correlation id |

**RLS:** `user_id` denormalized optional — or join via transaction; prefer denormalized `user_id` for RLS.

---

### 9.10 `budget_items` extensions (migration E)

| Column | Type | Null | Default |
|--------|------|------|---------|
| `source` | text | NO | `'manual'` | CHECK: manual, bank_import |
| `imported_transaction_id` | uuid | YES | FK imported_transactions SET NULL |
| `imported_transaction_split_id` | uuid | YES | FK splits SET NULL |

**Check:** not both FKs set on same row.

---

## 10. `budget_items` integration (exact behavior)

### 10.1 Matching

1. User selects manual `budget_item` in same month (warn if adjacent month).
2. Server validates: import `ledger_disposition = 'none'`, item has no other import link, amounts compatible (|import.amount| vs actual within tolerance or exact).
3. Set `imported_transactions.matched_budget_item_id`, `review_status = 'matched'`, `ledger_disposition = 'matched'`.
4. Insert `imported_transaction_ledger_links` (`link_kind = 'match'`).
5. **Update manual item:** set `paid = true` if posted; set `actual_amount = abs(import.amount)` if null; do **not** change `budget_amount` by default.
6. **Do not** set `budget_items.imported_transaction_id` on matched manual row (avoid unique conflict); link lives on import row + junction.

**Unresolved default:** whether to overwrite `name`/`category` on match — see §12.

### 10.2 Single commit (one new ledger row)

1. User categorizes → one split line or implicit full amount.
2. Atomic commit (§6.3): insert one `budget_item` with `source = bank_import`, `imported_transaction_id`, `actual_amount = abs(amount)`, `type` from sign, `paid = true`, `transaction_date`, `category` from split, `budget_amount = 0`.
3. Set `ledger_disposition = 'committed_single'`, `review_status = 'committed'`.
4. Loan/savings: if user assigns `loan_id` or savings fields on commit form, run existing **`processBudgetItemLoanPayment`** / savings sync **inside same DB transaction** after item insert.

### 10.3 Split commit (multiple rows)

1. N splits with sum = amount.
2. Insert N `budget_items`, each with `imported_transaction_split_id`, `source = bank_import`.
3. Update each split.`budget_item_id`.
4. `ledger_disposition = 'committed_split'`.

### 10.4 Transfer

1. Set `review_status = 'transfer'`, `ledger_disposition = 'transfer'`, assign shared `transfer_pair_id` on two imports.
2. **No** `budget_items` unless product later creates paired savings entries (explicit phase — default **no ledger rows**).

### 10.5 Exclude

1. `review_status = 'excluded'`, `ledger_disposition = 'excluded'`.
2. No budget rows.

### 10.6 Deletions and reversals

| Action | Behavior |
|--------|----------|
| User **unmatch** | Only if disposition `matched`: clear FKs, reset disposition `none`, review `unreviewed`; optional revert manual item `paid`/actual |
| User **uncommit** | Delete created `budget_items` (bank_import only), reverse loan/savings side effects via existing reverse helpers, clear split FKs, disposition `none` |
| Provider **removes** txn | `provider_lifecycle = removed`; if committed, set `needs_user_attention = true`, do not auto-delete ledger |
| User deletes manual item that was matched | SET NULL on `matched_budget_item_id`, reset import disposition |

**FK choices:** ON DELETE SET NULL on match FK from import → item preserves import row.

---

## 11. Implementation phases (A–H)

| Phase | Scope | Migrations / deliverables |
|-------|--------|---------------------------|
| **A. Schema and RLS** | Core tables without Plaid UI; Vault comment/stub; triggers | `20260804100000_bank_financial_accounts.sql`, `20260804101000_bank_plaid_items.sql`, `20260804102000_bank_imported_transactions.sql`, `20260804103000_bank_splits_and_links.sql`, `20260804104000_bank_webhooks_and_payloads.sql`, `20260804105000_bank_rls_and_triggers.sql` |
| **B. Manual financial accounts** | CRUD manual accounts only | App (later) |
| **C. Fake imported transaction fixtures** | `provider = 'fixture'` seed API | Test fixtures |
| **D. Review, match, exclude, transfer, split** | Inbox UI, no commit | App (later) |
| **E. Atomic ledger commit** | `budget_items` columns + commit RPC | `20260804106000_budget_items_bank_import_columns.sql` |
| **F. Plaid Sandbox connection** | Link + exchange + Vault write | App + API (later) |
| **G. Sync and webhook handling** | Sync loop, webhooks | App + API (later) |
| **H. Real-account pilot** | Production credentials, monitoring | Ops |

---

## 12. Unresolved design decisions

| # | Decision | Options | Recommendation |
|---|----------|---------|----------------|
| 1 | Match updates manual row metadata | actual/paid only vs also name/category | **actual + paid only** |
| 2 | Commit while `provider_lifecycle = pending` | block vs allow | **Block** until posted |
| 3 | Posted amount change after commit | auto-uncommit vs flag only | **Flag `needs_user_attention`**, manual uncommit |
| 4 | Transfer with only one leg visible | wait for pair vs single-sided transfer | **Allow single-sided** with optional later pairing |
| 5 | `budget_amount` on bank-created items | always 0 vs copy plan | **0** (actual-driven) |
| 6 | Category FK migration | text only vs dual write | **Dual: category_name + optional category_id** on splits |
| 7 | Expose `access_token_vault_id` to authenticated | hide via view vs column grants | **PostgREST view without column** |

---

## 13. Entity relationship summary

```mermaid
erDiagram
  auth_users ||--o{ financial_accounts : owns
  auth_users ||--o{ plaid_items : connects
  plaid_items ||--o{ financial_accounts : provides
  financial_accounts ||--o{ imported_transactions : has
  imported_transactions ||--o{ imported_transaction_splits : splits
  imported_transactions ||--o| imported_transactions : supersedes
  imported_transactions ||--o| budget_items : matches
  imported_transaction_splits ||--o| budget_items : commits
  imported_transactions ||--o{ imported_transaction_ledger_links : audits
  budget_items ||--o{ imported_transaction_ledger_links : audits
  imported_transactions ||--o| imported_transaction_provider_payloads : raw
  plaid_items ||--o{ plaid_webhook_events : webhooks
  imported_transactions ||--o{ imported_transaction_sync_events : history
```

**Vault:** `plaid_items.access_token_vault_id` → `vault.secrets` (not exposed to ER client layer).

---

## 14. Proposed migration filenames and order

| Order | Filename | Contents |
|-------|----------|----------|
| 1 | `20260804100000_bank_financial_accounts.sql` | `financial_accounts`, indexes, RLS |
| 2 | `20260804101000_bank_plaid_items.sql` | `plaid_items`, vault id column, RLS |
| 3 | `20260804102000_bank_imported_transactions.sql` | `imported_transactions`, provider/review/disposition checks, uniques |
| 4 | `20260804103000_bank_splits_and_links.sql` | splits, ledger_links, split-sum trigger |
| 5 | `20260804104000_bank_webhooks_and_payloads.sql` | webhook_events, provider_payloads, sync_events |
| 6 | `20260804105000_bank_rls_and_triggers.sql` | `user_can_access_bank_row`, child user_id sync trigger, disposition checks |
| 7 | `20260804106000_budget_items_bank_import_columns.sql` | budget_items extensions + uniques |
| 8 | `20260805100000_bank_vault_plaid_token_functions.sql` | SECURITY DEFINER token read/write wrappers (service_role only) |

**Households (later):** `20260810100000_households_and_members.sql` + `20260810101000_bank_rls_household_policies.sql`

Do **not** run against Supabase until reviewed.

---

## 15. RLS test plan

| # | Case | Method |
|---|------|--------|
| R1 | User A cannot SELECT User B `financial_accounts` | Supabase local / pgTAP / integration test with two JWTs |
| R2 | User A cannot UPDATE B `imported_transactions` | Same |
| R3 | User A cannot INSERT transaction with B `financial_account_id` | WITH CHECK fails |
| R4 | Authenticated cannot SELECT `plaid_webhook_events` | Expect 0 rows / permission denied |
| R5 | Authenticated cannot SELECT `imported_transaction_provider_payloads` | Default deny |
| R6 | Authenticated cannot execute `get_plaid_access_token` | Permission denied |
| R7 | service_role can sync upsert with correct user_id | Server integration test |
| R8 | After household migration: member sees shared `household_id` row | Two members same household |
| R9 | `household_id NULL` row invisible to other users | R8 control case |

Automate R1–R7 in Phase A gate; R8–R9 when households ship.

---

## 16. Integration test plan

| Phase | Tests |
|-------|--------|
| **A** | Migration applies idempotently; constraints reject bad disposition; split trigger rejects sum mismatch |
| **B** | Manual account CRUD round-trip under RLS |
| **C** | Fixture import upsert; duplicate `external_transaction_id` fails |
| **D** | Review state transitions; exclude/transfer do not create budget_items |
| **E** | Walmart split commit creates 4 items; second commit fails; uncommit reverses loan side effect (mock) |
| **E** | Match links without new item; unique matched_budget_item enforced |
| **F** | Exchange stores vault id, response body has no token |
| **G** | Pending→posted supersedes; inbox count not doubled; webhook idempotency |
| **G** | Removed provider txn flags attention when committed |
| **H** | Pilot smoke: single sandbox institution full loop |

Use Vitest for pure functions (`normalize-transaction`, split penny math, idempotency keys) and Supabase test harness for DB integration.

---

## 17. Architecture document cross-reference

Update the source architecture doc to point here for DDL detail; high-level flows remain in [`bank-integration-plaid-architecture.md`](./bank-integration-plaid-architecture.md).

**Schema deltas from source doc:**

- Split `provider_lifecycle` vs `review_status` vs `ledger_disposition` (replacing overloaded booleans/status).
- Vault as chosen secret store (`access_token_vault_id`).
- Canonical amount convention §3.
- `imported_transaction_ledger_links`, `provider_payloads`, `sync_events` tables.
- `connection_status` on `plaid_items`.
- Supersede columns for pending/posted.

---

BANK SCHEMA READY FOR IMPLEMENTATION
