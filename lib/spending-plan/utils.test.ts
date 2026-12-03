import {
  buildJenniferView,
  expenseItem,
  TEST_TODAY,
} from "@/lib/spending-plan/test-fixtures";
import {
  computeFlexibleSpendingMetrics,
  computeSpendingPlanMetrics,
  getDaysRemainingIncludingToday,
  getFlexibleCategories,
  getTrackedCategories,
  roundPace,
  sumCategoryBudget,
  sumCategorySpent,
} from "@/lib/spending-plan/utils";
import { describe, expect, it } from "vitest";

describe("spending plan flexible vs tracked utils", () => {
  const jennifer = buildJenniferView([
    expenseItem({ id: "e1", category: "Everything Else", actual_amount: 115 }),
    expenseItem({ id: "e2", category: "Dining Out", actual_amount: 36.15 }),
    expenseItem({ id: "e3", category: "Shopping", actual_amount: 42.5 }),
    expenseItem({ id: "e4", category: "Gas", actual_amount: 43.2 }),
  ]);

  it("counts days remaining including today through cycle end", () => {
    expect(getDaysRemainingIncludingToday("2026-08-14", TEST_TODAY)).toBe(9);
  });

  it("separates Jennifer flexible and tracked categories with correct totals", () => {
    const flexible = getFlexibleCategories(jennifer);
    const tracked = getTrackedCategories(jennifer);

    expect(flexible.map((category) => category.category)).toEqual([
      "Everything Else",
      "Dining Out",
      "Shopping",
    ]);
    expect(tracked.map((category) => category.category)).toEqual(["Gas"]);
    expect(sumCategoryBudget(flexible)).toBe(325);
    expect(sumCategorySpent(flexible)).toBeCloseTo(193.65, 2);
    expect(sumCategoryBudget(tracked)).toBe(100);
    expect(tracked[0]?.spent).toBe(43.2);
  });

  it("does not include Groceries on Jennifer's plan", () => {
    expect(jennifer.categories.some((category) => category.category === "Groceries")).toBe(
      false,
    );
  });

  it("computeFlexibleSpendingMetrics matches Spending Plan flexible remaining", () => {
    const metrics = computeFlexibleSpendingMetrics(jennifer);
    const fromPlanPage = computeSpendingPlanMetrics(jennifer, TEST_TODAY);

    expect(metrics.flexibleBudget).toBe(325);
    expect(metrics.flexibleSpent).toBeCloseTo(193.65, 2);
    expect(metrics.flexibleRemaining).toBeCloseTo(131.35, 2);
    expect(fromPlanPage.flexibleRemaining).toBe(metrics.flexibleRemaining);
  });

  it("calculates Today's Pace from flexible remaining only", () => {
    const metrics = computeSpendingPlanMetrics(jennifer, TEST_TODAY);

    expect(metrics.flexibleRemaining).toBeCloseTo(131.35, 2);
    expect(roundPace(metrics.currentDailyPace)).toBeCloseTo(14.59, 2);
    expect(metrics.trackedSpent).toBe(43.2);
  });

  it("does not change Today's Pace when only tracked category spending increases", () => {
    const before = computeSpendingPlanMetrics(jennifer, TEST_TODAY).currentDailyPace;
    const withGasSpend = buildJenniferView([
      expenseItem({ id: "e1", category: "Everything Else", actual_amount: 115 }),
      expenseItem({ id: "e2", category: "Dining Out", actual_amount: 36.15 }),
      expenseItem({ id: "e3", category: "Shopping", actual_amount: 42.5 }),
      expenseItem({ id: "e4", category: "Gas", actual_amount: 63.2 }),
    ]);

    const after = computeSpendingPlanMetrics(withGasSpend, TEST_TODAY).currentDailyPace;
    expect(after).toBe(before);
    expect(computeSpendingPlanMetrics(withGasSpend, TEST_TODAY).trackedSpent).toBe(63.2);
  });

  it("recalculates Today's Pace when flexible category spending increases", () => {
    const before = computeSpendingPlanMetrics(jennifer, TEST_TODAY).currentDailyPace;
    const withDiningSpend = buildJenniferView([
      expenseItem({ id: "e1", category: "Everything Else", actual_amount: 115 }),
      expenseItem({ id: "e2", category: "Dining Out", actual_amount: 46.15 }),
      expenseItem({ id: "e3", category: "Shopping", actual_amount: 42.5 }),
      expenseItem({ id: "e4", category: "Gas", actual_amount: 43.2 }),
    ]);

    const after = computeSpendingPlanMetrics(withDiningSpend, TEST_TODAY).currentDailyPace;
    expect(after).toBeLessThan(before);
  });

  it("updates pace when a category is toggled into or out of Today's Pace", () => {
    const baseline = computeSpendingPlanMetrics(jennifer, TEST_TODAY).currentDailyPace;
    const gasIncluded = {
      ...jennifer,
      categories: jennifer.categories.map((category) =>
        category.category === "Gas"
          ? { ...category, includedInTodaysPace: true }
          : category,
      ),
    };

    const withGasIncluded = computeSpendingPlanMetrics(gasIncluded, TEST_TODAY).currentDailyPace;
    expect(withGasIncluded).not.toBe(baseline);
  });

  it("does not return a negative daily pace when flexible spending is over budget", () => {
    const overFlexible = buildJenniferView([
      expenseItem({ id: "e1", category: "Everything Else", actual_amount: 250 }),
      expenseItem({ id: "e2", category: "Dining Out", actual_amount: 80 }),
      expenseItem({ id: "e3", category: "Shopping", actual_amount: 80 }),
    ]);

    const metrics = computeSpendingPlanMetrics(overFlexible, TEST_TODAY);
    expect(metrics.isFlexibleOverBudget).toBe(true);
    expect(metrics.currentDailyPace).toBe(0);
  });
});
