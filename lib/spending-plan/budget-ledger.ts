import { overlayLinkedSpend } from "@/lib/plaid/review";
import type { BudgetItemType } from "@/lib/types/budget";
import type {
  RecentSpendingRow,
  SpendingPlanCategoryRow,
  SpendingPlanCategoryView,
  SpendingPlanRow,
  SpendingPlanView,
} from "@/lib/types/spending-plan-ui";

export type SpendingPlanBudgetItemSlice = {
  id: string;
  user_id: string;
  name: string;
  category: string;
  type: BudgetItemType;
  actual_amount: number | null;
  transaction_date: string | null;
};

export function normalizeCategoryName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isDateInCycle(
  transactionDateIso: string,
  cycleStartIso: string,
  cycleEndIso: string,
): boolean {
  return transactionDateIso >= cycleStartIso && transactionDateIso <= cycleEndIso;
}

export function isCountableSpendingPlanExpense(
  item: SpendingPlanBudgetItemSlice,
  userId: string,
): boolean {
  if (item.user_id !== userId) {
    return false;
  }

  if (item.type !== "expense") {
    return false;
  }

  if (item.actual_amount === null || item.actual_amount === undefined) {
    return false;
  }

  if (Number(item.actual_amount) <= 0) {
    return false;
  }

  if (!item.transaction_date) {
    return false;
  }

  return true;
}

export function filterBudgetItemsForSpendingPlanCycle(
  items: SpendingPlanBudgetItemSlice[],
  userId: string,
  cycleStartIso: string,
  cycleEndIso: string,
  planCategoryNames: string[],
): SpendingPlanBudgetItemSlice[] {
  const allowed = new Set(planCategoryNames.map((name) => normalizeCategoryName(name)));

  return items.filter((item) => {
    if (!isCountableSpendingPlanExpense(item, userId)) {
      return false;
    }

    if (!isDateInCycle(item.transaction_date!, cycleStartIso, cycleEndIso)) {
      return false;
    }

    return allowed.has(normalizeCategoryName(item.category));
  });
}

export function sumSpentByPlanCategory(
  items: SpendingPlanBudgetItemSlice[],
  planCategories: Pick<SpendingPlanCategoryRow, "category_name">[],
): Map<string, number> {
  const totals = new Map<string, number>();

  for (const planCategory of planCategories) {
    totals.set(normalizeCategoryName(planCategory.category_name), 0);
  }

  for (const item of items) {
    const key = normalizeCategoryName(item.category);
    if (!totals.has(key)) {
      continue;
    }

    totals.set(key, (totals.get(key) ?? 0) + Number(item.actual_amount));
  }

  return totals;
}

export function buildRecentSpendingRows(
  items: SpendingPlanBudgetItemSlice[],
): RecentSpendingRow[] {
  return [...items]
    .sort((left, right) => {
      const dateCompare = (right.transaction_date ?? "").localeCompare(
        left.transaction_date ?? "",
      );
      if (dateCompare !== 0) {
        return dateCompare;
      }

      return right.id.localeCompare(left.id);
    })
    .map((item) => ({
      id: item.id,
      merchant: item.name,
      date: item.transaction_date!,
      amount: Number(item.actual_amount),
      category: item.category,
    }));
}

export function assertSpendingPlanOwnedByUser(plan: SpendingPlanRow, userId: string): boolean {
  return plan.user_id === userId;
}

export function budgetItemsToSpendingPlanSlices(
  items: Pick<
    SpendingPlanBudgetItemSlice,
    "id" | "user_id" | "name" | "category" | "type" | "actual_amount" | "transaction_date"
  >[],
): SpendingPlanBudgetItemSlice[] {
  return items.map((item) => ({
    id: item.id,
    user_id: item.user_id,
    name: item.name,
    category: item.category,
    type: item.type,
    actual_amount: item.actual_amount,
    transaction_date: item.transaction_date,
  }));
}

/**
 * Planned lines keep a hand-typed actual in the database. Bank charges applied
 * onto those lines are added here so Spending Plan spent matches the register.
 * Charges that already are their own budget rows are left alone.
 */
export function withLinkedBankSpend(
  items: SpendingPlanBudgetItemSlice[],
  linkedSpendByItemId: Record<string, number>,
): SpendingPlanBudgetItemSlice[] {
  return items.map((item) =>
    overlayLinkedSpend(
      item,
      Object.hasOwn(linkedSpendByItemId, item.id) ? linkedSpendByItemId[item.id] : undefined,
    ),
  );
}

/** Isolate plan category rows before recomputing spent (multi-plan forecast). */
export function cloneSpendingPlanView(plan: SpendingPlanView): SpendingPlanView {
  return {
    ...plan,
    categories: plan.categories.map((category) => ({ ...category })),
    recentSpending: (plan.recentSpending ?? []).map((row) => ({ ...row })),
  };
}

/** Recompute cycle `spent` from ledger rows so forecast matches the open budget month. */
export function refreshSpendingPlanViewSpent(
  plan: SpendingPlanView,
  budgetItems: SpendingPlanBudgetItemSlice[],
  userId: string,
): SpendingPlanView {
  const categoryNames = plan.categories.map((row) => row.category);
  const matchingItems = filterBudgetItemsForSpendingPlanCycle(
    budgetItems,
    userId,
    plan.cycleStartDate,
    plan.cycleEndDate,
    categoryNames,
  );
  const spentByCategory = sumSpentByPlanCategory(
    matchingItems,
    categoryNames.map((name) => ({ category_name: name })),
  );

  return {
    ...plan,
    categories: plan.categories.map((row) => ({
      ...row,
      spent: spentByCategory.get(normalizeCategoryName(row.category)) ?? 0,
    })),
    recentSpending: buildRecentSpendingRows(matchingItems),
  };
}

export function buildSpendingPlanView(
  plan: SpendingPlanRow,
  categoryRows: SpendingPlanCategoryRow[],
  budgetItems: SpendingPlanBudgetItemSlice[],
  userId: string,
): SpendingPlanView {
  if (!assertSpendingPlanOwnedByUser(plan, userId)) {
    throw new Error("Spending plan does not belong to this user.");
  }

  const cycleStart = plan.current_cycle_start;
  const cycleEnd = plan.current_cycle_end;
  const ownedCategories = categoryRows.filter(
    (row) => row.user_id === userId && row.spending_plan_id === plan.id,
  );

  const matchingItems = filterBudgetItemsForSpendingPlanCycle(
    budgetItems,
    userId,
    cycleStart,
    cycleEnd,
    ownedCategories.map((row) => row.category_name),
  );

  const spentByCategory = sumSpentByPlanCategory(matchingItems, ownedCategories);

  const categories: SpendingPlanCategoryView[] = ownedCategories.map((row) => ({
    id: row.id,
    category: row.category_name,
    budget: Number(row.cycle_budget_amount),
    spent: spentByCategory.get(normalizeCategoryName(row.category_name)) ?? 0,
    includedInTodaysPace: row.included_in_daily_pace,
    categoryId: row.category_id,
  }));

  return {
    id: plan.id,
    userId,
    name: plan.name,
    frequency: plan.cycle_frequency,
    cycleStartDate: cycleStart,
    cycleEndDate: cycleEnd,
    status: plan.active ? "active" : "archived",
    categories,
    recentSpending: buildRecentSpendingRows(matchingItems),
    paceStatus: "on_pace",
  };
}

export function getPrimaryActivePlanForPace(plans: SpendingPlanView[]): SpendingPlanView | null {
  const active = plans.filter((plan) => plan.status === "active");
  if (active.length === 0) {
    return null;
  }

  const namedJennifer = active.find((plan) =>
    plan.name.toLowerCase().includes("jennifer"),
  );
  return namedJennifer ?? active[0] ?? null;
}
