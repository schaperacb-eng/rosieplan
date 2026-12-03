import { describe, expect, it } from "vitest";
import {
  buildCategoryProjectionTargets,
  buildLedger,
  buildPrintSummary,
  getActualEndingBalance,
  getCategoryExpenseReservedAmount,
} from "@/lib/budget/utils";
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
    transaction_date: "2026-07-10",
    savings_account_id: null,
    savings_direction: null,
    loan_id: null,
    loan_payment_type: null,
    principal_override: null,
    interest_override: null,
    extra_principal_amount: 0,
    loan_payment_processed: false,
    created_at: "2026-07-01T00:00:00Z",
    ...overrides,
  };
}

describe("ledger ending balance consistency", () => {
  it("matches print and on-screen actual ending balances for income and expenses", () => {
    const items = [
      makeItem({
        id: "income-1",
        name: "Paycheck",
        type: "income",
        budget_amount: 5000,
        actual_amount: 5000,
        paid: true,
      }),
      makeItem({
        id: "expense-1",
        name: "Rent",
        type: "bill",
        budget_amount: 1500,
        actual_amount: 1500,
        paid: true,
      }),
      makeItem({
        id: "expense-2",
        name: "Groceries",
        type: "expense",
        budget_amount: 400,
        paid: true,
      }),
    ];

    const { summary } = buildLedger(1000, items);
    const printSummary = buildPrintSummary(1000, items);

    expect(getActualEndingBalance(summary)).toBe(summary.currentActualBalance);
    expect(printSummary.overview.actualEndingBalance).toBe(
      summary.currentActualBalance,
    );
    expect(printSummary.overview.actualEndingBalance).toBe(4100);
  });

  it("matches ending balances when savings transfers are included", () => {
    const items = [
      makeItem({
        id: "savings-1",
        name: "Emergency fund",
        type: "savings",
        category: "Savings",
        budget_amount: 500,
        actual_amount: 500,
        paid: true,
        savings_account_id: "savings-1",
        savings_direction: "to_savings",
      }),
      makeItem({
        id: "expense-1",
        name: "Utilities",
        type: "bill",
        budget_amount: 200,
        paid: true,
      }),
    ];

    const { summary } = buildLedger(2000, items);
    const printSummary = buildPrintSummary(2000, items);

    expect(printSummary.overview.actualEndingBalance).toBe(
      summary.currentActualBalance,
    );
    expect(printSummary.overview.actualEndingBalance).toBe(1300);
  });

  it("matches ending balances for positive and negative cleared adjustments", () => {
    const items = [
      makeItem({
        id: "income-1",
        name: "Bonus",
        type: "income",
        budget_amount: 1000,
        actual_amount: 1200,
        paid: true,
      }),
      makeItem({
        id: "expense-1",
        name: "Repair",
        type: "expense",
        budget_amount: 300,
        actual_amount: 450,
        paid: true,
      }),
    ];

    const { summary } = buildLedger(500, items);
    const printSummary = buildPrintSummary(500, items);

    expect(printSummary.overview.actualEndingBalance).toBe(
      summary.currentActualBalance,
    );
    expect(printSummary.overview.actualEndingBalance).toBe(1250);
  });

  it("matches ending balances for copied-style rows with budget-only cleared amounts", () => {
    const items = [
      makeItem({
        id: "bill-1",
        name: "Insurance",
        type: "bill",
        budget_amount: 250,
        actual_amount: null,
        paid: true,
      }),
      makeItem({
        id: "bill-2",
        name: "Internet",
        type: "bill",
        budget_amount: 80,
        actual_amount: null,
        paid: false,
      }),
    ];

    const { summary } = buildLedger(100, items);
    const printSummary = buildPrintSummary(100, items);

    expect(printSummary.overview.actualEndingBalance).toBe(
      summary.currentActualBalance,
    );
    expect(printSummary.overview.actualEndingBalance).toBe(-150);
  });

  it("matches ending balances for empty budgets with only a starting baseline", () => {
    const { summary } = buildLedger(2500, []);
    const printSummary = buildPrintSummary(2500, []);

    expect(printSummary.overview.actualEndingBalance).toBe(
      summary.currentActualBalance,
    );
    expect(printSummary.overview.actualEndingBalance).toBe(2500);
  });

  it("matches ending balances for empty budgets without a starting baseline", () => {
    const { summary } = buildLedger(0, []);
    const printSummary = buildPrintSummary(0, []);

    expect(printSummary.overview.actualEndingBalance).toBe(
      summary.currentActualBalance,
    );
    expect(printSummary.overview.actualEndingBalance).toBe(0);
  });
});

describe("Current Bank Balance (buildLedger)", () => {
  it("tracks cleared activity only in projectedEndingBalance", () => {
    const items = [
      makeItem({
        id: "dining-budget",
        name: "Dining Out",
        category: "Dining Out",
        type: "expense",
        budget_amount: 100,
        actual_amount: null,
        paid: false,
        transaction_date: "2026-07-01",
      }),
      makeItem({
        id: "dining-1",
        name: "Cafe",
        category: "Dining Out",
        type: "expense",
        budget_amount: 0,
        actual_amount: 20,
        paid: true,
        transaction_date: "2026-07-05",
      }),
      makeItem({
        id: "dining-2",
        name: "Restaurant",
        category: "Dining Out",
        type: "expense",
        budget_amount: 0,
        actual_amount: 26.72,
        paid: true,
        transaction_date: "2026-07-12",
      }),
    ];

    expect(getCategoryExpenseReservedAmount(100, 46.72)).toBeCloseTo(53.28, 2);

    const targets = buildCategoryProjectionTargets(items);
    expect(targets.get("expense:Dining Out")).toBe(100);

    const { summary } = buildLedger(1000, items);

    expect(summary.actualExpenses).toBeCloseTo(46.72, 2);
    expect(summary.currentActualBalance).toBeCloseTo(953.28, 2);
    expect(summary.projectedEndingBalance).toBe(summary.currentActualBalance);
  });

  it("uses actual on cleared rows without changing CBB twice", () => {
    const items = [
      makeItem({
        id: "dining-over",
        name: "Dining splurge",
        category: "Dining Out",
        type: "expense",
        budget_amount: 100,
        actual_amount: 125,
        paid: true,
        transaction_date: "2026-07-08",
      }),
    ];

    const { summary } = buildLedger(500, items);

    expect(summary.projectedEndingBalance).toBe(375);
    expect(summary.currentActualBalance).toBe(375);
  });

  it("totals several cleared transactions in one category", () => {
    const items = [
      makeItem({
        id: "shop-budget",
        name: "Shopping",
        category: "Shopping",
        type: "expense",
        budget_amount: 200,
        actual_amount: null,
        paid: false,
        transaction_date: "2026-07-02",
      }),
      makeItem({
        id: "shop-1",
        name: "Store A",
        category: "Shopping",
        type: "expense",
        budget_amount: 0,
        actual_amount: 42.5,
        paid: true,
        transaction_date: "2026-07-06",
      }),
      makeItem({
        id: "shop-2",
        name: "Store B",
        category: "Shopping",
        type: "expense",
        budget_amount: 0,
        actual_amount: 30,
        paid: true,
        transaction_date: "2026-07-15",
      }),
    ];

    const { summary } = buildLedger(2000, items);

    expect(summary.actualExpenses).toBe(72.5);
    expect(summary.currentActualBalance).toBe(1927.5);
    expect(summary.projectedEndingBalance).toBe(1927.5);
  });

  it("leaves CBB unchanged for uncleared category budget rows", () => {
    const items = [
      makeItem({
        id: "gas-budget",
        name: "Gas",
        category: "Gas",
        type: "expense",
        budget_amount: 200,
        actual_amount: null,
        paid: false,
        transaction_date: "2026-07-01",
      }),
    ];

    const { summary } = buildLedger(1000, items);

    expect(summary.currentActualBalance).toBe(1000);
    expect(summary.projectedEndingBalance).toBe(1000);
  });

  it("applies cleared budget and actual on the same row once", () => {
    const items = [
      makeItem({
        id: "gas-combined",
        name: "Gas",
        category: "Gas",
        type: "expense",
        budget_amount: 100,
        actual_amount: 89.55,
        paid: true,
        transaction_date: "2026-07-08",
      }),
    ];

    const { summary } = buildLedger(329.35, items);

    expect(summary.currentActualBalance).toBeCloseTo(239.8, 2);
    expect(summary.projectedEndingBalance).toBeCloseTo(239.8, 2);
  });

  it("adds cleared income without forecast projection in buildLedger", () => {
    const items = [
      makeItem({
        id: "pay-budget",
        name: "Paycheck",
        category: "Salary",
        type: "income",
        budget_amount: 5000,
        actual_amount: null,
        paid: false,
        transaction_date: "2026-07-01",
      }),
      makeItem({
        id: "pay-actual",
        name: "Paycheck deposit",
        category: "Salary",
        type: "income",
        budget_amount: 0,
        actual_amount: 5000,
        paid: true,
        transaction_date: "2026-07-01",
      }),
    ];

    const { summary } = buildLedger(500, items);

    expect(summary.projectedEndingBalance).toBe(5500);
    expect(summary.currentActualBalance).toBe(5500);
  });
});
