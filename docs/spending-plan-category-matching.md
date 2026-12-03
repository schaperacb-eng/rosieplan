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

## Bank charges

Reviewed bank charges count as spent in two ways:

- A charge saved as its own budget row is a normal expense. Its stored `actual_amount` counts when the category and date match. Pending and posted charges both count once they are reviewed into the budget.
- A charge added onto a planned line is not stored in that line’s typed actual. When the Spending Plan loads, those linked charges are added on top of the typed amount, the same way the budget register does. Transfers and excluded charges do not count.

## Cross-month cycles

Queries filter by **`transaction_date` only**, not by monthly `budgets.month`, so a two-week cycle spanning July and August includes expenses from both months.

## Future upgrade

When `budget_items` gains a stable `category_id` FK:

- Prefer matching on `category_id` when both the plan row and budget item have IDs.
- Fall back to normalized `category_name` ↔ `budget_items.category` for legacy rows.
- Keep `category_name` on plan rows as a display snapshot when category names are renamed.
