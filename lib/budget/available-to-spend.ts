import type { BudgetItem } from "@/lib/types/budget";
import { buildCategorySummary } from "@/lib/budget/utils";

/** How many category rows the mobile home screen shows. */
export const TOP_SPEND_CATEGORY_LIMIT = 4;

export type SpendCategoryProgress = {
  category: string;
  planned: number;
  spent: number;
  remaining: number;
  /** Spent divided by planned. Null when money was spent with nothing planned. */
  progress: number | null;
  isOverBudget: boolean;
};

export type AvailableToSpendSummary = {
  /** Planned bills and spending that have not been used yet. Negative when over plan. */
  available: number;
  planned: number;
  spent: number;
  progress: number | null;
  isOverBudget: boolean;
  categories: SpendCategoryProgress[];
};

function toProgress(category: string, planned: number, spent: number): SpendCategoryProgress {
  const remaining = planned - spent;

  return {
    category,
    planned,
    spent,
    remaining,
    progress: planned > 0 ? spent / planned : spent > 0 ? null : 0,
    isOverBudget: spent > planned,
  };
}

/**
 * Available to spend is the unused part of this month's bills and day-to-day
 * spending plan. Income and savings transfers are not spending, so they stay
 * out of the total. Spent amounts follow the ledger category summary: an
 * entered actual counts, otherwise a cleared row counts its budget, and an
 * open row with no actual counts as not yet spent.
 */
export function buildAvailableToSpend(
  items: BudgetItem[],
  limit = TOP_SPEND_CATEGORY_LIMIT,
): AvailableToSpendSummary {
  const { expenses } = buildCategorySummary(items);
  const categories = expenses.rows
    .map((row) => toProgress(row.category, row.budgetedAmount, row.actualAmount))
    .sort((left, right) => {
      const leftWeight = Math.max(left.planned, left.spent);
      const rightWeight = Math.max(right.planned, right.spent);

      if (leftWeight !== rightWeight) {
        return rightWeight - leftWeight;
      }

      return left.category.localeCompare(right.category);
    });

  const planned = expenses.totals.budgetedAmount;
  const spent = expenses.totals.actualAmount;

  return {
    available: planned - spent,
    planned,
    spent,
    progress: planned > 0 ? spent / planned : spent > 0 ? null : 0,
    isOverBudget: spent > planned,
    categories: categories.slice(0, Math.max(0, limit)),
  };
}

/** Width of a progress fill, capped at a full track. Over-plan spending fills the track. */
export function spendBarPercent(
  progress: number | null,
  isOverBudget: boolean,
): number {
  if (isOverBudget) {
    return 100;
  }

  if (progress === null || !Number.isFinite(progress) || progress <= 0) {
    return 0;
  }

  return Math.min(progress, 1) * 100;
}
