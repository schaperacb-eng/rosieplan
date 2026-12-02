import { describe, expect, it } from "vitest";
import { buildBudgetForecastView } from "@/lib/budget/forecast-register";
import {
  applySpendingPlanReservations,
  computeSpendingPlanReservationAudit,
} from "@/lib/budget/spending-plan-ledger-reservations";
import { buildLedger } from "@/lib/budget/utils";
import {
  buildSpendingPlanView,
} from "@/lib/spending-plan/budget-ledger";
import {
  buildJenniferCategoryRows,
  buildJenniferPlanRow,
  buildJenniferView,
  expenseItem,
  TEST_CYCLE,
  TEST_TODAY,
  TEST_USER_ID,
} from "@/lib/spending-plan/test-fixtures";
import type { BudgetItem } from "@/lib/types/budget";
import type { SpendingPlanView } from "@/lib/types/spending-plan-ui";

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

function buildPlanWithRemaining(remainingTotal: number): SpendingPlanView {
  const plan = buildJenniferView([]);
  return {
    ...plan,
    categories: [
      {
        id: "flex",
        category: "Everything Else",
        budget: remainingTotal,
        spent: 0,
        includedInTodaysPace: true,
        categoryId: null,
      },
    ],
  };
}

describe("Spending Plan ledger reservations", () => {
  it("reserves current-cycle remainder and next-cycle allowance together", () => {
    const plan = buildPlanWithRemaining(189.96);
    const beginningBalance = 5000;
    const items = [
      makeItem({
        id: "rent",
        name: "Rent",
        category: "Housing",
        type: "expense",
        budget_amount: 2000,
        actual_amount: 2000,
        paid: true,
        transaction_date: "2026-08-01",
      }),
      makeItem({
        id: "allowance-next",
        name: "Jennifer's Allowance",
        category: "Jennifer's Allowance",
        type: "expense",
        budget_amount: 625,
        transaction_date: "2026-08-15",
      }),
    ];

    const base = buildLedger(beginningBalance, items);
    const audit = computeSpendingPlanReservationAudit(beginningBalance, items, plan, TEST_CYCLE.start)!;

    expect(audit.currentSpendingPlanRemaining.amount).toBeCloseTo(189.96, 2);
    expect(audit.nextCycleAllowance.amount).toBe(625);
    expect(audit.currentSpendingPlanRemaining.additionalProjectedDeduction).toBe(0);
    expect(audit.nextCycleAllowance.additionalProjectedDeduction).toBe(0);
    expect(audit.totalAdditionalProjectedDeduction).toBe(0);
    expect(audit.adjustedProjectedEndingBalance).toBeCloseTo(2185.04, 2);

    const withReservations = applySpendingPlanReservations(beginningBalance, items, plan, TEST_CYCLE.start);
    expect(withReservations.summary.projectedEndingBalance).toBeCloseTo(
      audit.adjustedProjectedEndingBalance,
      2,
    );
    expect(withReservations.summary.currentActualBalance).toBe(base.summary.currentActualBalance);
  });

  it("does not double-count same-cycle allowance and plan remainder", () => {
    const plan = buildPlanWithRemaining(300);
    const items = [
      makeItem({
        id: "allowance-current",
        name: "Jennifer's Allowance",
        category: "Jennifer's Allowance",
        type: "expense",
        budget_amount: 300,
        transaction_date: TEST_CYCLE.start,
      }),
    ];

    const audit = computeSpendingPlanReservationAudit(1000, items, plan, TEST_TODAY)!;
    expect(audit.currentSpendingPlanRemaining.amount).toBe(300);
    expect(audit.sameCycleOverlapRemoved).toBe(300);
    expect(audit.totalAdditionalProjectedDeduction).toBe(0);
    expect(audit.currentSpendingPlanRemaining.additionalProjectedDeduction).toBe(0);

    const base = buildLedger(1000, items);
    const view = buildBudgetForecastView(1000, items, plan, TEST_TODAY);
    const flexibleLine = view.forecastLines.find(
      (line) => line.kind === "spending_plan_flexible_reserve",
    );
    expect(flexibleLine?.forecastDelta).toBe(-300);
    expect(audit.adjustedProjectedEndingBalance).toBeCloseTo(view.forecastEndingBalance, 2);
    expect(base.summary.projectedEndingBalance).toBe(1000);
  });

  it("counts different-cycle plan remainder and next-cycle allowance separately", () => {
    const plan = buildPlanWithRemaining(189.96);
    const items = [
      makeItem({
        id: "allowance-next",
        name: "Jennifer's Allowance",
        category: "Allowance",
        type: "expense",
        budget_amount: 625,
        transaction_date: "2026-08-15",
      }),
    ];

    const audit = computeSpendingPlanReservationAudit(2000, items, plan, TEST_TODAY)!;
    expect(audit.currentSpendingPlanRemaining.additionalProjectedDeduction).toBe(0);
    expect(audit.nextCycleAllowance.amount).toBe(625);
    expect(audit.nextCycleAllowance.additionalProjectedDeduction).toBe(0);
    expect(audit.sameCycleOverlapRemoved).toBe(0);
  });

  it("leaves Current Bank Balance unchanged when reservations apply", () => {
    const plan = buildJenniferView([
      expenseItem({ id: "spend-1", category: "Dining Out", actual_amount: 36.15 }),
    ]);
    const items = [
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
    ];

    const base = buildLedger(1000, items);
    const withReservations = applySpendingPlanReservations(1000, items, plan);

    expect(withReservations.summary.currentActualBalance).toBe(
      base.summary.currentActualBalance,
    );
    expect(withReservations.summary.actualExpenses).toBe(base.summary.actualExpenses);
  });

  it("handles cycles that cross calendar months", () => {
    const plan = buildSpendingPlanView(
      buildJenniferPlanRow({
        current_cycle_start: "2026-08-25",
        current_cycle_end: "2026-09-07",
      }),
      buildJenniferCategoryRows(),
      [],
      TEST_USER_ID,
    );
    const planWithRemaining: SpendingPlanView = {
      ...plan,
      cycleStartDate: "2026-08-25",
      cycleEndDate: "2026-09-07",
      categories: [
        {
          id: "flex",
          category: "Everything Else",
          budget: 120,
          spent: 0,
          includedInTodaysPace: true,
          categoryId: null,
        },
      ],
    };

    const items = [
      makeItem({
        id: "allowance-next",
        name: "Jennifer's Allowance",
        category: "Jennifer's Allowance",
        type: "expense",
        budget_amount: 625,
        transaction_date: "2026-09-08",
      }),
    ];

    const audit = computeSpendingPlanReservationAudit(1500, items, planWithRemaining, "2026-08-28")!;
    expect(audit.currentSpendingPlanRemaining.additionalProjectedDeduction).toBe(0);
    expect(audit.nextCycleAllowance.amount).toBe(625);
    expect(audit.nextCycleAllowance.additionalProjectedDeduction).toBe(0);
  });

  it("still applies plan remainder when monthly category budgets share the active cycle dates", () => {
    const plan = buildJenniferView([
      expenseItem({
        id: "dining-spend",
        category: "Dining Out",
        actual_amount: 36.15,
        transaction_date: "2026-08-04",
      }),
    ]);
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

    const audit = computeSpendingPlanReservationAudit(1000, items, plan, TEST_CYCLE.start)!;
    expect(audit.currentSpendingPlanRemaining.amount).toBeGreaterThan(0);
    expect(audit.currentSpendingPlanRemaining.additionalProjectedDeduction).toBeLessThanOrEqual(
      audit.currentSpendingPlanRemaining.amount,
    );
    expect(
      buildBudgetForecastView(1000, items, plan, TEST_CYCLE.start).forecastLines.some((line) =>
        line.label.includes("Flexible Spending Remaining"),
      ),
    ).toBe(true);
  });

  it("matches August audit expectation: BRB drops by plan remainder when allowance is next-cycle", () => {
    const plan = buildPlanWithRemaining(189.96);
    const beginningBalance = 1564.15;
    const items = [
      makeItem({
        id: "allowance-next",
        name: "Jennifer's Allowance",
        category: "Jennifer's Allowance",
        type: "expense",
        budget_amount: 625,
        transaction_date: "2026-08-15",
      }),
    ];

    const base = buildLedger(beginningBalance, items);
    const audit = computeSpendingPlanReservationAudit(beginningBalance, items, plan, TEST_CYCLE.start)!;

    expect(base.summary.projectedEndingBalance).toBeCloseTo(1564.15, 2);
    expect(audit.ledgerProjectedEndingBeforeAdjustments).toBeCloseTo(749.19, 2);
    expect(audit.adjustedProjectedEndingBalance).toBeCloseTo(749.19, 2);
  });

  it("lowers displayed BRB below the last ledger row when plan remainder is reserved", () => {
    const plan = buildPlanWithRemaining(189.96);
    const beginningBalance = 333.15;
    const items: BudgetItem[] = [];

    const base = buildLedger(beginningBalance, items);
    const withReservations = applySpendingPlanReservations(beginningBalance, items, plan, TEST_CYCLE.start);

    expect(base.summary.projectedEndingBalance).toBeCloseTo(333.15, 2);
    expect(withReservations.summary.projectedEndingBalance).toBeCloseTo(143.19, 2);
    expect(withReservations.rows).toHaveLength(0);
    expect(withReservations.spendingPlanReservations?.ledgerProjectedEndingBeforeAdjustments).toBeCloseTo(
      143.19,
      2,
    );
  });
});
