# Spending Plan category matching (temporary)

## Current ledger model

`public.budget_items` stores **`category` as plain text**, not a foreign key to `public.categories`.
The Budget UI picks names from the user’s category list, but ledger rows only persist the name string.

## How Spending Plan assigns spending

1. Plan categories live in `spending_plan_categories` with:
   - `category_name` — snapshot used for matching (required)
   - `category_id` — optional link to `categories.id` for future use; **not used for ledger matching today**
2. At read time, RosiePlan loads the signed-in user’s `budget_items` and sums **`actual_amount`**
   for rows that are:
   - `type = 'expense'`
   - `actual_amount > 0`
   - `transaction_date` within `[current_cycle_start, current_cycle_end]` (inclusive)
   - `category` text matches a plan category’s `category_name` after normalization (trim + collapse whitespace)
3. Rows with only a budget amount and no actual, or with `actual_amount` null/zero, **do not** count as spent.
4. Expenses in categories **not** on the plan (e.g. Groceries on Jennifer’s plan) are ignored.

## Cross-month cycles

Queries filter by **`transaction_date` only**, not by monthly `budgets.month`, so a two-week cycle spanning July and August includes expenses from both months.

## Future upgrade

When `budget_items` gains a stable `category_id` FK:

- Prefer matching on `category_id` when both the plan row and budget item have IDs.
- Fall back to normalized `category_name` ↔ `budget_items.category` for legacy rows.
- Keep `category_name` on plan rows as a display snapshot when category names are renamed.
