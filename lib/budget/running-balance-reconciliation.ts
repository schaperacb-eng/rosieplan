import type { BudgetItem } from "@/lib/types/budget";
import type { SpendingPlanView } from "@/lib/types/spending-plan-ui";
import type { SpendingPlanReservationAudit } from "@/lib/budget/spending-plan-ledger-reservations";
import {
  buildBudgetForecastView,
  computeIncomeCategoryRemaining,
} from "@/lib/budget/forecast-register";
import {
  buildLedger,
  getLedgerProjectionGroupKey,
  normalizeCategoryIdentity,
} from "@/lib/budget/utils";

export type ExpenseCategoryReconciliationRow = {
  category: string;
  totalBudgeted: number;
  totalActual: number;
  remainingReserved: number;
  projectedCategoryExpense: number;
};

export type IncomeCategoryReconciliationRow = {
  category: string;
  totalBudgeted: number;
  totalActual: number;
  projectedCategoryIncome: number;
};

export type OtherProjectedDeductionRow = {
  itemId: string;
  name: string;
  category: string;
  type: string;
  projectedAmount: number;
  projectedDelta: number;
};

export type SpendingPlanCategoryCoverageRow = {
  category: string;
  hasBudgetRowInMonth: boolean;
  ledgerBudgetTotal: number;
  wouldDoubleCountIfAlsoSubtractedFromPlan: boolean;
};

export type BudgetedRunningBalanceReconciliation = {
  beginningBalance: number;
  incomeCategories: IncomeCategoryReconciliationRow[];
  expenseCategories: ExpenseCategoryReconciliationRow[];
  otherProjectedRows: OtherProjectedDeductionRow[];
  sumProjectedIncome: number;
  sumProjectedExpenses: number;
  sumOtherProjectedDeltas: number;
  calculatedBudgetedRunningBalance: number;
  ledgerProjectedEndingBalance: number;
  actualExpensesRecorded: number;
  currentBankBalance: number;
  matchesLedger: boolean;
  spendingPlanReservations: SpendingPlanReservationAudit | null;
};

/** Audit trail for Forecast Ending Balance (monthly budget_items + calculated reserves). */
export function buildBudgetedRunningBalanceReconciliation(
  beginningBalance: number,
  items: BudgetItem[],
  activeSpendingPlan: SpendingPlanView | null = null,
): BudgetedRunningBalanceReconciliation {
  const { summary } = buildLedger(beginningBalance, items);
  const forecastView = buildBudgetForecastView(
    beginningBalance,
    items,
    activeSpendingPlan,
  );
  const spendingPlanReservations = forecastView.spendingPlanAudit;
  const projectedEndingBalance = forecastView.forecastEndingBalance;

  const incomeCategoryNames = new Set<string>();
  for (const item of items) {
    if (item.type === "income") {
      incomeCategoryNames.add(normalizeCategoryIdentity(item.category));
    }
  }

  const incomeCategories: IncomeCategoryReconciliationRow[] = [...incomeCategoryNames]
    .sort()
    .map((normalized) => {
      const display =
        items.find(
          (item) =>
            item.type === "income" &&
            normalizeCategoryIdentity(item.category) === normalized,
        )?.category ?? normalized;
      const row = computeIncomeCategoryRemaining(display, items);
      return {
        category: display,
        totalBudgeted: row.budgeted,
        totalActual: row.cleared,
        projectedCategoryIncome: row.cleared + row.remaining,
      };
    });

  const expenseCategories: ExpenseCategoryReconciliationRow[] =
    forecastView.categoryReserveAudit.map((row) => ({
      category: row.category,
      totalBudgeted: row.categoryBudget,
      totalActual: row.clearedSpending + row.pendingSpending,
      remainingReserved: row.remainingReserve,
      projectedCategoryExpense:
        row.clearedSpending + row.pendingSpending + row.remainingReserve,
    }));

  expenseCategories.sort((left, right) => left.category.localeCompare(right.category));

  const otherProjectedRows: OtherProjectedDeductionRow[] = [];
  let sumOtherProjectedDeltas = 0;

  for (const line of forecastView.forecastLines) {
    if (line.isCalculatedReserve) {
      continue;
    }
    if (line.sourceItem && getLedgerProjectionGroupKey(line.sourceItem) !== null) {
      continue;
    }
    if (line.forecastDelta === 0) {
      continue;
    }

    otherProjectedRows.push({
      itemId: line.sourceItem?.id ?? line.id,
      name: line.label,
      category: line.category,
      type: line.sourceItem?.type ?? "forecast",
      projectedAmount: Math.abs(line.forecastDelta),
      projectedDelta: line.forecastDelta,
    });
    sumOtherProjectedDeltas += line.forecastDelta;
  }

  const sumProjectedIncome = incomeCategories.reduce(
    (sum, row) => sum + row.projectedCategoryIncome,
    0,
  );
  const sumProjectedExpenses = expenseCategories.reduce(
    (sum, row) => sum + row.projectedCategoryExpense,
    0,
  );

  const calculatedBudgetedRunningBalance =
    forecastView.currentBankBalance +
    forecastView.forecastLines.reduce((sum, line) => sum + line.forecastDelta, 0);

  return {
    beginningBalance,
    incomeCategories,
    expenseCategories,
    otherProjectedRows,
    sumProjectedIncome,
    sumProjectedExpenses,
    sumOtherProjectedDeltas,
    calculatedBudgetedRunningBalance,
    ledgerProjectedEndingBalance: projectedEndingBalance,
    actualExpensesRecorded: summary.actualExpenses,
    currentBankBalance: summary.currentActualBalance,
    matchesLedger:
      Math.abs(calculatedBudgetedRunningBalance - projectedEndingBalance) < 0.005,
    spendingPlanReservations,
  };
}

/** Compare Spending Plan category names to monthly budget rows (no double-count). */
export function auditSpendingPlanCategoryCoverage(
  spendingPlanCategoryNames: string[],
  items: BudgetItem[],
): SpendingPlanCategoryCoverageRow[] {
  const ledgerBudgetByCategory = new Map<string, number>();

  for (const item of items) {
    const key = getLedgerProjectionGroupKey(item);
    if (!key?.startsWith("expense:")) {
      continue;
    }

    const category = normalizeCategoryIdentity(item.category);
    ledgerBudgetByCategory.set(
      category,
      (ledgerBudgetByCategory.get(category) ?? 0) + Number(item.budget_amount),
    );
  }

  return spendingPlanCategoryNames.map((name) => {
    const category = normalizeCategoryIdentity(name);
    const ledgerBudgetTotal = ledgerBudgetByCategory.get(category) ?? 0;

    return {
      category,
      hasBudgetRowInMonth: ledgerBudgetTotal > 0,
      ledgerBudgetTotal,
      wouldDoubleCountIfAlsoSubtractedFromPlan: ledgerBudgetTotal > 0,
    };
  });
}

export { getCategoryExpenseReservedAmount } from "@/lib/budget/utils";
export { computeCategoryProjectionTarget } from "@/lib/budget/utils";
