import { describe, expect, it } from "vitest";
import {
  buildLedger,
  buildPrintSummary,
  getActualEndingBalance,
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
