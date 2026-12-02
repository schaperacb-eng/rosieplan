import { describe, expect, it } from "vitest";
import {
  buildAvailableToSpend,
  spendBarPercent,
} from "@/lib/budget/available-to-spend";
import type { BudgetItem } from "@/lib/types/budget";

function makeItem(
  overrides: Partial<BudgetItem> &
    Pick<BudgetItem, "id" | "name" | "type" | "budget_amount">,
): BudgetItem {
  return {
    budget_id: "budget-1",
    user_id: "user-1",
    category: "General",
    actual_amount: null,
    paid: false,
    transaction_date: "2026-12-04",
    savings_account_id: null,
    savings_direction: null,
    loan_id: null,
    loan_payment_type: null,
    principal_override: null,
    interest_override: null,
    extra_principal_amount: 0,
    loan_payment_processed: false,
    created_at: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

describe("buildAvailableToSpend", () => {
  it("treats an empty month as nothing planned and nothing spent", () => {
    expect(buildAvailableToSpend([])).toEqual({
      available: 0,
      planned: 0,
      spent: 0,
      progress: 0,
      isOverBudget: false,
      categories: [],
    });
  });

  it("leaves unpaid bills and expenses available and ignores income and savings", () => {
    const summary = buildAvailableToSpend([
      makeItem({
        id: "income",
        name: "Paycheck",
        type: "income",
        category: "Income",
        budget_amount: 4000,
        actual_amount: 4000,
        paid: true,
      }),
      makeItem({
        id: "rent",
        name: "Rent",
        type: "bill",
        category: "Housing",
        budget_amount: 1500,
      }),
      makeItem({
        id: "groceries",
        name: "Groceries",
        type: "expense",
        category: "Groceries",
        budget_amount: 400,
        actual_amount: 125,
      }),
      makeItem({
        id: "savings",
        name: "Emergency fund",
        type: "savings",
        category: "Savings",
        budget_amount: 500,
        paid: true,
        savings_account_id: "savings-1",
        savings_direction: "to_savings",
      }),
    ]);

    expect(summary.planned).toBe(1900);
    expect(summary.spent).toBe(125);
    expect(summary.available).toBe(1775);
    expect(summary.progress).toBeCloseTo(125 / 1900);
    expect(summary.isOverBudget).toBe(false);
    expect(summary.categories.map((category) => category.category)).toEqual([
      "Housing",
      "Groceries",
    ]);
  });

  it("counts a cleared row with no actual as spent at its budget", () => {
    const summary = buildAvailableToSpend([
      makeItem({
        id: "bus",
        name: "Bus pass",
        type: "expense",
        category: "Transport",
        budget_amount: 80,
        paid: true,
      }),
    ]);

    expect(summary.spent).toBe(80);
    expect(summary.available).toBe(0);
    expect(summary.categories[0]?.progress).toBe(1);
  });

  it("marks the plan over budget when spending passes what was planned", () => {
    const summary = buildAvailableToSpend([
      makeItem({
        id: "dining",
        name: "Dinner",
        type: "expense",
        category: "Dining",
        budget_amount: 200,
        actual_amount: 260,
      }),
      makeItem({
        id: "coffee",
        name: "Coffee",
        type: "expense",
        category: "Dining",
        budget_amount: 40,
        actual_amount: 10,
      }),
    ]);

    expect(summary.planned).toBe(240);
    expect(summary.spent).toBe(270);
    expect(summary.available).toBe(-30);
    expect(summary.isOverBudget).toBe(true);
    expect(summary.categories).toHaveLength(1);
    expect(summary.categories[0]).toMatchObject({
      category: "Dining",
      remaining: -30,
      isOverBudget: true,
    });
  });

  it("keeps the biggest categories and ranks unplanned spending by what was spent", () => {
    const summary = buildAvailableToSpend(
      [
        makeItem({
          id: "a",
          name: "A",
          type: "expense",
          category: "Alpha",
          budget_amount: 50,
        }),
        makeItem({
          id: "b",
          name: "B",
          type: "bill",
          category: "Bravo",
          budget_amount: 300,
        }),
        makeItem({
          id: "c",
          name: "C",
          type: "expense",
          category: "Charlie",
          budget_amount: 0,
          actual_amount: 80,
        }),
        makeItem({
          id: "d",
          name: "D",
          type: "expense",
          category: "Delta",
          budget_amount: 120,
        }),
      ],
      3,
    );

    expect(summary.categories.map((category) => category.category)).toEqual([
      "Bravo",
      "Delta",
      "Charlie",
    ]);
    expect(summary.categories[2]?.progress).toBeNull();
    expect(summary.categories[2]?.isOverBudget).toBe(true);
    expect(summary.available).toBe(50 + 300 + 120 - 80);
    expect(summary.progress).toBeCloseTo(80 / 470);
  });

  it("labels a blank category as uncategorized", () => {
    const summary = buildAvailableToSpend([
      makeItem({
        id: "misc",
        name: "Misc",
        type: "expense",
        category: "   ",
        budget_amount: 15,
      }),
    ]);

    expect(summary.categories[0]?.category).toBe("Uncategorized");
  });
});

describe("spendBarPercent", () => {
  it("caps a full or over-plan bar at 100", () => {
    expect(spendBarPercent(1, false)).toBe(100);
    expect(spendBarPercent(1.4, true)).toBe(100);
    expect(spendBarPercent(null, true)).toBe(100);
  });

  it("returns the filled portion of an under-plan bar", () => {
    expect(spendBarPercent(0.25, false)).toBe(25);
    expect(spendBarPercent(0, false)).toBe(0);
    expect(spendBarPercent(null, false)).toBe(0);
  });
});
