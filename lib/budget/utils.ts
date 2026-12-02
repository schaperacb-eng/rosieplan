import type {
  BudgetItem,
  BudgetItemType,
  CategoryChartSlice,
  CategorySummary,
  CategorySummaryRow,
  CategorySummarySection,
  LedgerRow,
  LedgerSummary,
  PrintExpenseCategoryRow,
  PrintSummary,
} from "@/lib/types/budget";
import type { LoanPayment } from "@/lib/types/loan";

export function getCurrentMonthKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}-01`;
}

export function parseMonthKey(value: string | undefined): string {
  if (!value) {
    return getCurrentMonthKey();
  }

  if (/^\d{4}-\d{2}-01$/.test(value)) {
    return value;
  }

  if (/^\d{4}-\d{2}$/.test(value)) {
    return `${value}-01`;
  }

  return getCurrentMonthKey();
}

export function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-");
  const date = new Date(Number(year), Number(month) - 1, 1);
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  return getCurrentMonthKey(date);
}

export function shiftTransactionDateToNextMonth(
  date: string | null,
  nextMonthKey: string,
): string | null {
  if (!date) {
    return null;
  }

  const dateKey = normalizeTransactionDate(date);
  const day = Number(dateKey.split("-")[2]);
  const [targetYear, targetMonth] = nextMonthKey.split("-").map(Number);
  const daysInTargetMonth = new Date(targetYear, targetMonth, 0).getDate();
  const targetDay = Math.min(day, daysInTargetMonth);

  return `${targetYear}-${String(targetMonth).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`;
}

export function buildBudgetItemFingerprint(item: {
  name: string;
  category: string;
  budget_amount: number;
  type: string;
  transaction_date: string | null;
}): string {
  const normalizedDate = item.transaction_date
    ? normalizeTransactionDate(item.transaction_date)
    : "";

  return [
    item.name.trim().toLowerCase(),
    item.category.trim().toLowerCase(),
    Number(item.budget_amount).toFixed(2),
    item.type,
    normalizedDate,
  ].join("|");
}

export function isCopyableBudgetAmount(
  budgetAmount: number | null | undefined,
): boolean {
  if (budgetAmount === null || budgetAmount === undefined) {
    return false;
  }

  const amount = Number(budgetAmount);
  return !Number.isNaN(amount) && amount > 0;
}

export function isCopyableBudgetItem(item: {
  budget_amount: number | null | undefined;
}): boolean {
  return isCopyableBudgetAmount(item.budget_amount);
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

export function parseBudgetAmountInput(value: string): number {
  const trimmed = value.trim();
  if (trimmed === "") {
    return NaN;
  }

  return Number(trimmed);
}

export function validateBudgetAmount(amount: number): string | null {
  if (Number.isNaN(amount)) {
    return "Enter a valid budget amount.";
  }

  if (amount < 0) {
    return "Budget amount cannot be negative.";
  }

  return null;
}

export function formatTransactionDate(date: string | null): string {
  if (!date) {
    return "—";
  }

  const dateKey = normalizeTransactionDate(date);
  const [year, month, day] = dateKey.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function normalizeTransactionDate(date: string | null): string {
  if (!date) {
    return "";
  }

  return date.split("T")[0];
}

export function getTodayDateKey(): string {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isExpenseType(type: BudgetItemType): boolean {
  return type === "bill" || type === "expense";
}

export function isSavingsTransfer(item: BudgetItem): boolean {
  return (
    item.type === "savings" &&
    item.savings_account_id !== null &&
    item.savings_direction !== null &&
    (item.savings_direction === "to_savings" ||
      item.savings_direction === "from_savings" ||
      item.savings_direction === "to" ||
      item.savings_direction === "from")
  );
}

function getNormalizedSavingsDirection(
  item: BudgetItem,
): "to_savings" | "from_savings" | null {
  if (item.savings_direction === "to_savings" || item.savings_direction === "to") {
    return "to_savings";
  }

  if (
    item.savings_direction === "from_savings" ||
    item.savings_direction === "from"
  ) {
    return "from_savings";
  }

  return null;
}

export function getBudgetDelta(type: BudgetItemType, amount: number): number {
  return type === "income" ? amount : -amount;
}

export function getCheckingLedgerDelta(
  item: BudgetItem,
  amount: number,
): number {
  if (isSavingsTransfer(item)) {
    const direction = getNormalizedSavingsDirection(item);

    if (direction === "to_savings") {
      return -amount;
    }

    if (direction === "from_savings") {
      return amount;
    }
  }

  return getBudgetDelta(item.type, amount);
}

export function getProjectedEffectiveAmount(item: BudgetItem): number {
  if (item.actual_amount !== null && item.actual_amount !== undefined) {
    return Number(item.actual_amount);
  }
  return Number(item.budget_amount);
}

export function getProjectedDelta(item: BudgetItem): number {
  return getCheckingLedgerDelta(item, getProjectedEffectiveAmount(item));
}

export function normalizeCategoryIdentity(category: string): string {
  return category.trim() || "Uncategorized";
}

export type LedgerProjectionGroupKey = string;

/** Income and expense ledger rows aggregate projected amounts by category name. */
export function getLedgerProjectionGroupKey(
  item: BudgetItem,
): LedgerProjectionGroupKey | null {
  if (isSavingsTransfer(item)) {
    return null;
  }

  const category = normalizeCategoryIdentity(item.category);

  if (item.type === "income") {
    return `income:${category}`;
  }

  if (isExpenseType(item.type)) {
    return `expense:${category}`;
  }

  return null;
}

export function computeCategoryProjectionTarget(
  totalBudgeted: number,
  totalActual: number,
): number {
  return Math.max(totalBudgeted, totalActual);
}

export function buildCategoryProjectionTargets(
  items: BudgetItem[],
): Map<LedgerProjectionGroupKey, number> {
  const budgeted = new Map<LedgerProjectionGroupKey, number>();
  const actual = new Map<LedgerProjectionGroupKey, number>();

  for (const item of items) {
    const key = getLedgerProjectionGroupKey(item);
    if (!key) {
      continue;
    }

    budgeted.set(key, (budgeted.get(key) ?? 0) + Number(item.budget_amount));

    if (item.actual_amount !== null && item.actual_amount !== undefined) {
      actual.set(key, (actual.get(key) ?? 0) + Number(item.actual_amount));
    }
  }

  const keys = new Set([...budgeted.keys(), ...actual.keys()]);
  const targets = new Map<LedgerProjectionGroupKey, number>();

  for (const key of keys) {
    targets.set(
      key,
      computeCategoryProjectionTarget(budgeted.get(key) ?? 0, actual.get(key) ?? 0),
    );
  }

  return targets;
}

export function getRowProjectionCandidateAmount(item: BudgetItem): number {
  const budget = Number(item.budget_amount);
  const actual =
    item.actual_amount !== null && item.actual_amount !== undefined
      ? Number(item.actual_amount)
      : 0;

  return Math.max(budget, actual);
}

function getRowProjectionClaimAmount(item: BudgetItem): number {
  return getRowProjectionCandidateAmount(item);
}

/**
 * Applies category-level max(budget, actual) projection across rows in sort order
 * without double-counting budget and actual lines in the same category.
 */
export function getProjectedDeltaWithCategoryTargets(
  item: BudgetItem,
  targets: Map<LedgerProjectionGroupKey, number>,
  appliedByGroup: Map<LedgerProjectionGroupKey, number>,
  isLastRowInCategoryGroup = false,
): number {
  const key = getLedgerProjectionGroupKey(item);
  if (!key) {
    return getProjectedDelta(item);
  }

  const target = targets.get(key) ?? 0;
  const applied = appliedByGroup.get(key) ?? 0;
  const remaining = Math.max(0, target - applied);

  if (remaining <= 0) {
    return 0;
  }

  let claim: number;
  if (isLastRowInCategoryGroup) {
    claim = remaining;
  } else {
    const candidate = getRowProjectionClaimAmount(item);
    claim = Math.min(candidate, remaining);
  }

  appliedByGroup.set(key, applied + claim);

  return getCheckingLedgerDelta(item, claim);
}

/** Unspent category budget still reserved against the checking ledger (expenses). */
export function getCategoryExpenseReservedAmount(
  totalBudgeted: number,
  totalActual: number,
): number {
  return Math.max(0, totalBudgeted - totalActual);
}

export function getEffectiveActualAmount(item: BudgetItem): number {
  if (item.actual_amount !== null && item.actual_amount !== undefined) {
    return Number(item.actual_amount);
  }
  return Number(item.budget_amount);
}

export function getActualDelta(item: BudgetItem): number {
  const amount = getEffectiveActualAmount(item);
  return getCheckingLedgerDelta(item, amount);
}

export function calculateDifference(item: BudgetItem): {
  difference: number | null;
  isFavorable: boolean | null;
} {
  if (item.actual_amount === null || item.actual_amount === undefined) {
    return { difference: null, isFavorable: null };
  }

  const budgetAmount = Number(item.budget_amount);
  const actualAmount = Number(item.actual_amount);

  const difference =
    item.type === "income"
      ? actualAmount - budgetAmount
      : budgetAmount - actualAmount;

  return {
    difference,
    isFavorable: difference >= 0,
  };
}

export function sortItemsByTransactionDate(items: BudgetItem[]): BudgetItem[] {
  return [...items].sort((left, right) => {
    const leftDate = left.transaction_date
      ? normalizeTransactionDate(left.transaction_date)
      : "9999-12-31";
    const rightDate = right.transaction_date
      ? normalizeTransactionDate(right.transaction_date)
      : "9999-12-31";

    if (leftDate !== rightDate) {
      return leftDate.localeCompare(rightDate);
    }

    return left.created_at.localeCompare(right.created_at);
  });
}

export function findHighlightRowId(
  sortedItems: BudgetItem[],
  today = getTodayDateKey(),
): string | null {
  if (sortedItems.length === 0) {
    return null;
  }

  const exactMatch = sortedItems.find(
    (item) =>
      normalizeTransactionDate(item.transaction_date) === today,
  );
  if (exactMatch) {
    return exactMatch.id;
  }

  const upcoming = sortedItems.find((item) => {
    const date = normalizeTransactionDate(item.transaction_date);
    return date && date >= today;
  });
  if (upcoming) {
    return upcoming.id;
  }

  return sortedItems[sortedItems.length - 1].id;
}

export function buildLedger(
  beginningBalance: number,
  items: BudgetItem[],
): { rows: LedgerRow[]; summary: LedgerSummary } {
  const sortedItems = sortItemsByTransactionDate(items);
  const highlightRowId = findHighlightRowId(sortedItems);

  let originalBudgetRunningBalance = beginningBalance;
  let actualRunningBalance = beginningBalance;
  let lastClearedBankBalance = beginningBalance;

  const rows: LedgerRow[] = sortedItems.map((item) => {
    originalBudgetRunningBalance += getCheckingLedgerDelta(
      item,
      Number(item.budget_amount),
    );

    if (item.paid) {
      actualRunningBalance += getActualDelta(item);
      lastClearedBankBalance = actualRunningBalance;
    }

    const { difference, isFavorable } = calculateDifference(item);

    return {
      item,
      difference,
      isFavorable,
      projectedRunningBalance: lastClearedBankBalance,
      actualRunningBalance: lastClearedBankBalance,
      isHighlighted: item.id === highlightRowId,
    };
  });

  const budgetedIncome = items
    .filter((item) => item.type === "income")
    .reduce((sum, item) => sum + Number(item.budget_amount), 0);
  const budgetedExpenses = items
    .filter((item) => isExpenseType(item.type))
    .reduce((sum, item) => sum + Number(item.budget_amount), 0);

  const actualIncome = items
    .filter((item) => item.type === "income" && item.actual_amount !== null)
    .reduce((sum, item) => sum + Number(item.actual_amount), 0);
  const actualExpenses = items
    .filter((item) => isExpenseType(item.type) && item.actual_amount !== null)
    .reduce((sum, item) => sum + Number(item.actual_amount), 0);

  const projectedEndingBalance = actualRunningBalance;
  const originalBudgetEndingBalance = originalBudgetRunningBalance;
  const currentActualBalance = actualRunningBalance;

  const totalBudgetVariance = rows.reduce((sum, row) => {
    if (row.difference === null) {
      return sum;
    }
    return sum + row.difference;
  }, 0);

  return {
    rows,
    summary: {
      beginningBalance,
      budgetedIncome,
      actualIncome,
      budgetedExpenses,
      actualExpenses,
      currentActualBalance,
      projectedEndingBalance,
      originalBudgetEndingBalance,
      totalBudgetVariance,
    },
  };
}

export function getCategorySummaryActualAmount(item: BudgetItem): number {
  if (item.actual_amount !== null && item.actual_amount !== undefined) {
    return Number(item.actual_amount);
  }

  if (item.paid) {
    return Number(item.budget_amount);
  }

  return 0;
}

export function getCategorySummaryClearedAmount(item: BudgetItem): number {
  if (!item.paid) {
    return 0;
  }

  if (item.actual_amount !== null && item.actual_amount !== undefined) {
    return Number(item.actual_amount);
  }

  return Number(item.budget_amount);
}

export function getCategorySummaryUnclearedProjectedAmount(item: BudgetItem): number {
  if (item.paid) {
    return 0;
  }

  if (item.actual_amount !== null && item.actual_amount !== undefined) {
    return Number(item.actual_amount);
  }

  return Number(item.budget_amount);
}

function createEmptyCategorySummaryRow(category: string): Omit<
  CategorySummaryRow,
  "variance" | "isFavorable"
> {
  return {
    category,
    budgetedAmount: 0,
    actualAmount: 0,
    clearedAmount: 0,
    unclearedProjectedAmount: 0,
  };
}

function finalizeCategorySummaryRow(
  row: Omit<CategorySummaryRow, "variance" | "isFavorable">,
  isIncome: boolean,
): CategorySummaryRow {
  const variance = isIncome
    ? row.actualAmount - row.budgetedAmount
    : row.budgetedAmount - row.actualAmount;

  return {
    ...row,
    variance,
    isFavorable: variance >= 0,
  };
}

function buildCategorySummarySection(
  items: BudgetItem[],
  isIncome: boolean,
  totalLabel: string,
): CategorySummarySection {
  const grouped = new Map<string, Omit<CategorySummaryRow, "variance" | "isFavorable">>();

  for (const item of items) {
    const category = item.category.trim() || "Uncategorized";
    const current = grouped.get(category) ?? createEmptyCategorySummaryRow(category);

    current.budgetedAmount += Number(item.budget_amount);
    current.actualAmount += getCategorySummaryActualAmount(item);
    current.clearedAmount += getCategorySummaryClearedAmount(item);
    current.unclearedProjectedAmount += getCategorySummaryUnclearedProjectedAmount(item);

    grouped.set(category, current);
  }

  const rows = [...grouped.values()]
    .sort((left, right) => left.category.localeCompare(right.category))
    .map((row) => finalizeCategorySummaryRow(row, isIncome));

  const totalsBase = rows.reduce(
    (totals, row) => ({
      category: totalLabel,
      budgetedAmount: totals.budgetedAmount + row.budgetedAmount,
      actualAmount: totals.actualAmount + row.actualAmount,
      clearedAmount: totals.clearedAmount + row.clearedAmount,
      unclearedProjectedAmount:
        totals.unclearedProjectedAmount + row.unclearedProjectedAmount,
    }),
    createEmptyCategorySummaryRow(totalLabel),
  );

  return {
    rows,
    totals: finalizeCategorySummaryRow(totalsBase, isIncome),
  };
}

export function buildCategorySummary(items: BudgetItem[]): CategorySummary {
  const incomeItems = items.filter((item) => item.type === "income");
  const expenseItems = items.filter(
    (item) => isExpenseType(item.type) && !isSavingsTransfer(item),
  );

  const income = buildCategorySummarySection(incomeItems, true, "Total Income");
  const expenses = buildCategorySummarySection(
    expenseItems,
    false,
    "Total Expenses",
  );

  return {
    income,
    expenses,
    net: {
      budgetedNet: income.totals.budgetedAmount - expenses.totals.budgetedAmount,
      actualNet: income.totals.actualAmount - expenses.totals.actualAmount,
      clearedNet: income.totals.clearedAmount - expenses.totals.clearedAmount,
      remainingProjectedNet:
        income.totals.unclearedProjectedAmount -
        expenses.totals.unclearedProjectedAmount,
    },
  };
}

export function getCategoryChartActualAmount(item: BudgetItem): number | null {
  if (item.actual_amount !== null && item.actual_amount !== undefined) {
    return Number(item.actual_amount);
  }

  if (item.paid) {
    return Number(item.budget_amount);
  }

  return null;
}

export function buildCategoryChartData(items: BudgetItem[]): CategoryChartSlice[] {
  const grouped = new Map<string, number>();

  for (const item of items) {
    if (isSavingsTransfer(item)) {
      continue;
    }

    const amount = getCategoryChartActualAmount(item);
    if (amount === null) {
      continue;
    }

    const category = item.category.trim() || "Uncategorized";
    grouped.set(category, (grouped.get(category) ?? 0) + amount);
  }

  const slices = [...grouped.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .filter((slice) => slice.amount > 0);

  const total = slices.reduce((sum, slice) => sum + slice.amount, 0);
  if (total <= 0) {
    return [];
  }

  return slices
    .map((slice) => ({
      ...slice,
      percentage: (slice.amount / total) * 100,
    }))
    .sort((left, right) => right.amount - left.amount);
}

function buildPrintExpenseCategoryRow(
  category: string,
  budget: number,
  actual: number,
): PrintExpenseCategoryRow {
  const difference = budget - actual;

  return {
    category,
    budget,
    actual,
    difference,
    percentUsed: budget > 0 ? (actual / budget) * 100 : null,
    isUnderBudget: actual <= budget,
  };
}

export function getActualEndingBalance(summary: LedgerSummary): number {
  return summary.currentActualBalance;
}

export function buildPrintSummary(
  beginningBalance: number,
  items: BudgetItem[],
  loanPayments: Array<
    LoanPayment & {
      loan_name?: string;
    }
  > = [],
): PrintSummary {
  const { summary } = buildLedger(beginningBalance, items);
  const categorySummary = buildCategorySummary(items);

  const expenseCategories = categorySummary.expenses.rows.map((row) =>
    buildPrintExpenseCategoryRow(row.category, row.budgetedAmount, row.actualAmount),
  );

  const expenseTotals = buildPrintExpenseCategoryRow(
    "Total",
    categorySummary.expenses.totals.budgetedAmount,
    categorySummary.expenses.totals.actualAmount,
  );

  return {
    overview: {
      beginningBalance: summary.beginningBalance,
      budgetedIncome: summary.budgetedIncome,
      budgetedExpenses: summary.budgetedExpenses,
      projectedEndingBalance: summary.projectedEndingBalance,
      actualIncome: summary.actualIncome,
      actualExpenses: summary.actualExpenses,
      actualEndingBalance: getActualEndingBalance(summary),
    },
    expenseCategories,
    expenseTotals,
    loanPayments: loanPayments.map((payment) => ({
      loanName: payment.loan_name ?? "Loan",
      totalPayment: Number(payment.total_payment),
      principal: Number(payment.principal_amount),
      interest: Number(payment.interest_amount),
      extraPrincipal: Number(payment.extra_principal),
      endingBalance: Number(payment.ending_balance),
    })),
  };
}
