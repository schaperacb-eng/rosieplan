import { describe, expect, it } from "vitest";
import {
  auditSpendingPlanCategoryCoverage,
  buildBudgetedRunningBalanceReconciliation,
} from "@/lib/budget/running-balance-reconciliation";
import { buildBudgetForecastView } from "@/lib/budget/forecast-register";
import { buildLedger } from "@/lib/budget/utils";
import { JENNIFER_DEFAULT_CATEGORIES } from "@/lib/spending-plan/default-plan";
import type { BudgetItem } from "@/lib/types/budget";

function makeItem(
  overrides: Partial<BudgetItem> & Pick<BudgetItem, "id" | "name" | "type" | "budget_amount">,
): BudgetItem {
  return {
    budget_id: "budget-1",
    user_id: "user-1",
    category: "General",
    actual_amount: null,
    paid: false,
    transaction_date: "2026-08-04",
    savings_account_id: null,
    savings_direction: null,
    loan_id: null,
    loan_payment_type: null,
    principal_override: null,
    interest_override: null,
    extra_principal_amount: 0,
    loan_payment_processed: false,
    created_at: "2026-08-01T00:00:00Z",
    ...overrides,
  };
}

describe("Budgeted Running Balance reconciliation", () => {
  it("explains the $239.80 vs $229.35 drift when Gas budget and actual share one row", () => {
    const items = [
      makeItem({
        id: "gas",
        name: "Gas fill-up",
        category: "Gas",
        type: "expense",
        budget_amount: 100,
        actual_amount: 89.55,
        paid: true,
        transaction_date: "2026-08-03",
      }),
    ];

    const beginningBalance = 329.35;
    const reconciliation = buildBudgetedRunningBalanceReconciliation(
      beginningBalance,
      items,
    );

    expect(reconciliation.currentBankBalance).toBeCloseTo(239.8, 2);
    expect(reconciliation.ledgerProjectedEndingBalance).toBeCloseTo(229.35, 2);
    expect(reconciliation.matchesLedger).toBe(true);

    const gas = reconciliation.expenseCategories.find((row) => row.category === "Gas");
    expect(gas?.remainingReserved).toBeCloseTo(10.45, 2);
    expect(gas?.projectedCategoryExpense).toBe(100);

    const buggyProjection = beginningBalance - 89.55;
    expect(buggyProjection).toBeCloseTo(239.8, 2);
    expect(reconciliation.ledgerProjectedEndingBalance).toBe(
      beginningBalance - (gas?.projectedCategoryExpense ?? 0),
    );
  });

  it("matches ledger totals via category income and expense targets", () => {
    const items = [
      makeItem({
        id: "dining-budget",
        name: "Dining Out",
        category: "Dining Out",
        type: "expense",
        budget_amount: 100,
        actual_amount: null,
        transaction_date: "2026-08-01",
      }),
      makeItem({
        id: "dining-actual",
        name: "Cafe",
        category: "Dining Out",
        type: "expense",
        budget_amount: 0,
        actual_amount: 46.72,
        paid: true,
        transaction_date: "2026-08-05",
      }),
      makeItem({
        id: "income",
        name: "Paycheck",
        category: "Salary",
        type: "income",
        budget_amount: 5000,
        actual_amount: 5000,
        paid: true,
        transaction_date: "2026-08-01",
      }),
    ];

    const reconciliation = buildBudgetedRunningBalanceReconciliation(500, items);
    expect(reconciliation.matchesLedger).toBe(true);

    const dining = reconciliation.expenseCategories.find(
      (row) => row.category === "Dining Out",
    );
    expect(dining?.remainingReserved).toBeCloseTo(53.28, 2);
    expect(dining?.projectedCategoryExpense).toBe(100);
  });

  it("does not double-count Spending Plan categories that already exist in budget_items", () => {
    const planNames = JENNIFER_DEFAULT_CATEGORIES.map((row) => row.category_name);
    const items = [
      makeItem({
        id: "everything",
        name: "Everything Else",
        category: "Everything Else",
        type: "expense",
        budget_amount: 200,
        transaction_date: "2026-08-01",
      }),
      makeItem({
        id: "dining",
        name: "Dining Out",
        category: "Dining Out",
        type: "expense",
        budget_amount: 60,
        actual_amount: 36.15,
        paid: true,
        transaction_date: "2026-08-04",
      }),
      makeItem({
        id: "shopping",
        name: "Shopping",
        category: "Shopping",
        type: "expense",
        budget_amount: 65,
        transaction_date: "2026-08-01",
      }),
      makeItem({
        id: "gas",
        name: "Gas",
        category: "Gas",
        type: "expense",
        budget_amount: 100,
        actual_amount: 43.2,
        paid: true,
        transaction_date: "2026-08-02",
      }),
    ];

    const coverage = auditSpendingPlanCategoryCoverage(planNames, items);
    expect(coverage.every((row) => row.hasBudgetRowInMonth)).toBe(true);
    expect(coverage.every((row) => row.wouldDoubleCountIfAlsoSubtractedFromPlan)).toBe(
      true,
    );

    const reconciliation = buildBudgetedRunningBalanceReconciliation(1000, items);
    const flexibleNames = ["Everything Else", "Dining Out", "Shopping"];
    const flexibleReserved = reconciliation.expenseCategories
      .filter((row) => flexibleNames.includes(row.category))
      .reduce((sum, row) => sum + row.remainingReserved, 0);

    expect(flexibleReserved).toBeCloseTo(200 - 0 + (60 - 36.15) + (65 - 0), 2);

    const gas = reconciliation.expenseCategories.find((row) => row.category === "Gas");
    expect(gas?.remainingReserved).toBeCloseTo(56.8, 2);
    expect(gas?.projectedCategoryExpense).toBe(100);
  });

  it("keeps forecast ending stable when a later-dated cleared row is in the item list", () => {
    const augustItems = [
      makeItem({
        id: "aug-gas",
        name: "Gas",
        category: "Gas",
        type: "expense",
        budget_amount: 100,
        actual_amount: 40,
        paid: true,
        transaction_date: "2026-08-30",
      }),
    ];

    const withSeptemberExpense = [
      ...augustItems,
      makeItem({
        id: "sep-gas",
        name: "Gas",
        category: "Gas",
        type: "expense",
        budget_amount: 0,
        actual_amount: 10.45,
        paid: true,
        transaction_date: "2026-09-02",
      }),
    ];

    const augustForecast = buildBudgetForecastView(1000, augustItems);
    const combinedForecast = buildBudgetForecastView(1000, withSeptemberExpense);
    const combinedLedger = buildLedger(1000, withSeptemberExpense);

    expect(augustForecast.forecastEndingBalance).toBe(900);
    expect(combinedForecast.forecastEndingBalance).toBe(900);
    expect(combinedLedger.summary.currentActualBalance).toBeCloseTo(949.55, 2);
    expect(combinedLedger.summary.projectedEndingBalance).toBeCloseTo(949.55, 2);
    expect(combinedLedger.summary.actualExpenses).toBeCloseTo(50.45, 2);
    expect(buildLedger(1000, augustItems).summary.actualExpenses).toBe(40);
  });

  it("preserves exact cents without rounding drift", () => {
    const items = [
      makeItem({
        id: "cents",
        name: "Split dining",
        category: "Dining Out",
        type: "expense",
        budget_amount: 100,
        actual_amount: 46.72,
        paid: true,
        transaction_date: "2026-08-06",
      }),
    ];

    const { summary } = buildLedger(1000.33, items);
    expect(summary.projectedEndingBalance).toBeCloseTo(953.61, 2);
    expect(summary.currentActualBalance).toBeCloseTo(953.61, 2);
    expect(buildBudgetForecastView(1000.33, items).forecastEndingBalance).toBeCloseTo(
      900.33,
      2,
    );

    const reconciliation = buildBudgetedRunningBalanceReconciliation(1000.33, items);
    expect(reconciliation.matchesLedger).toBe(true);
    expect(reconciliation.expenseCategories[0]?.remainingReserved).toBeCloseTo(
      53.28,
      2,
    );
  });
});
