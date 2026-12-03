import {
  assertSpendingPlanOwnedByUser,
  buildSpendingPlanView,
  filterBudgetItemsForSpendingPlanCycle,
  isCountableSpendingPlanExpense,
  withLinkedBankSpend,
} from "@/lib/spending-plan/budget-ledger";
import {
  buildJenniferCategoryRows,
  buildJenniferPlanRow,
  buildJenniferView,
  expenseItem,
  OTHER_USER_ID,
  TEST_CYCLE,
  TEST_USER_ID,
} from "@/lib/spending-plan/test-fixtures";
import { computeSpendingPlanMetrics, roundPace } from "@/lib/spending-plan/utils";
import { describe, expect, it } from "vitest";

describe("spending plan budget ledger", () => {
  it("includes a real budget expense by category and date", () => {
    const view = buildJenniferView([
      expenseItem({ id: "e1", category: "Dining Out", actual_amount: 36.15 }),
    ]);

    const dining = view.categories.find((row) => row.category === "Dining Out");
    expect(dining?.spent).toBeCloseTo(36.15, 2);
  });

  it("excludes budgeted-only rows with no actual spending", () => {
    const view = buildJenniferView([
      expenseItem({
        id: "e-budget-only",
        actual_amount: null,
        transaction_date: "2026-08-05",
      }),
    ]);

    expect(view.categories.every((row) => row.spent === 0)).toBe(true);
  });

  it("excludes expenses outside the cycle", () => {
    const view = buildJenniferView([
      expenseItem({
        id: "e-outside",
        category: "Gas",
        actual_amount: 40,
        transaction_date: "2026-07-31",
      }),
    ]);

    expect(view.categories.find((row) => row.category === "Gas")?.spent).toBe(0);
  });

  it("includes expenses when the cycle crosses two calendar months", () => {
    const plan = buildJenniferPlanRow({
      current_cycle_start: "2026-07-28",
      current_cycle_end: "2026-08-10",
    });

    const view = buildSpendingPlanView(
      plan,
      buildJenniferCategoryRows(),
      [
        expenseItem({
          id: "july",
          category: "Shopping",
          actual_amount: 20,
          transaction_date: "2026-07-30",
        }),
        expenseItem({
          id: "august",
          category: "Shopping",
          actual_amount: 22.5,
          transaction_date: "2026-08-02",
        }),
      ],
      TEST_USER_ID,
    );

    expect(view.categories.find((row) => row.category === "Shopping")?.spent).toBe(42.5);
  });

  it("updates tracked totals for Gas without changing Today's Pace", () => {
    const baselineItems = [
      expenseItem({ id: "flex", category: "Everything Else", actual_amount: 50 }),
      expenseItem({ id: "gas", category: "Gas", actual_amount: 43.2 }),
    ];
    const baseline = computeSpendingPlanMetrics(
      buildJenniferView(baselineItems),
      "2026-08-06",
    );
    const withMoreGas = computeSpendingPlanMetrics(
      buildJenniferView([
        ...baselineItems,
        expenseItem({ id: "gas2", category: "Gas", actual_amount: 20, transaction_date: "2026-08-04" }),
      ]),
      "2026-08-06",
    );

    expect(withMoreGas.trackedSpent).toBeCloseTo(63.2, 2);
    expect(withMoreGas.currentDailyPace).toBe(baseline.currentDailyPace);
    expect(withMoreGas.flexibleSpent).toBe(baseline.flexibleSpent);
  });

  it("changes Today's Pace when flexible category spending increases", () => {
    const baseline = computeSpendingPlanMetrics(
      buildJenniferView([
        expenseItem({ id: "d1", category: "Dining Out", actual_amount: 10 }),
      ]),
      "2026-08-06",
    );
    const higher = computeSpendingPlanMetrics(
      buildJenniferView([
        expenseItem({ id: "d1", category: "Dining Out", actual_amount: 30 }),
      ]),
      "2026-08-06",
    );

    expect(higher.flexibleSpent).toBeGreaterThan(baseline.flexibleSpent);
    expect(higher.currentDailyPace).toBeLessThan(baseline.currentDailyPace);
  });

  it("does not count Groceries because they are not on Jennifer's plan", () => {
    const view = buildJenniferView([
      expenseItem({
        id: "groceries",
        category: "Groceries",
        actual_amount: 120,
        transaction_date: "2026-08-05",
      }),
    ]);

    expect(view.categories.some((row) => row.category === "Groceries")).toBe(false);
    expect(view.recentSpending.some((row) => row.category === "Groceries")).toBe(false);
  });

  it("reflects editing or deleting budget actuals in totals", () => {
    const withExpense = buildJenniferView([
      expenseItem({ id: "e1", category: "Shopping", actual_amount: 42.5 }),
    ]);
    expect(withExpense.categories.find((row) => row.category === "Shopping")?.spent).toBe(42.5);

    const deleted = buildJenniferView([]);
    expect(deleted.categories.find((row) => row.category === "Shopping")?.spent).toBe(0);

    const edited = buildJenniferView([
      expenseItem({ id: "e1", category: "Shopping", actual_amount: 10 }),
    ]);
    expect(edited.categories.find((row) => row.category === "Shopping")?.spent).toBe(10);
  });

  it("rejects building a view when the plan belongs to another user", () => {
    expect(() =>
      buildSpendingPlanView(
        buildJenniferPlanRow({ user_id: OTHER_USER_ID }),
        buildJenniferCategoryRows(),
        [],
        TEST_USER_ID,
      ),
    ).toThrow(/does not belong/);
  });

  it("filters ledger rows to the signed-in user only", () => {
    const items = filterBudgetItemsForSpendingPlanCycle(
      [
        expenseItem({ id: "mine", category: "Gas", actual_amount: 5 }),
        expenseItem({ id: "theirs", user_id: OTHER_USER_ID, category: "Gas", actual_amount: 99 }),
      ],
      TEST_USER_ID,
      TEST_CYCLE.start,
      TEST_CYCLE.end,
      ["Gas"],
    );

    expect(items).toHaveLength(1);
    expect(items[0]?.id).toBe("mine");
  });

  it("never returns a negative daily pace when flexible spending is over budget", () => {
    const view = buildJenniferView([
      expenseItem({ id: "over", category: "Everything Else", actual_amount: 250 }),
      expenseItem({ id: "over2", category: "Dining Out", actual_amount: 80 }),
      expenseItem({ id: "over3", category: "Shopping", actual_amount: 80 }),
    ]);

    const metrics = computeSpendingPlanMetrics(view, "2026-08-06");
    expect(metrics.isFlexibleOverBudget).toBe(true);
    expect(metrics.currentDailyPace).toBe(0);
    expect(roundPace(metrics.currentDailyPace)).toBe(0);
  });

  it("confirms plan ownership helper", () => {
    expect(assertSpendingPlanOwnedByUser(buildJenniferPlanRow(), TEST_USER_ID)).toBe(true);
    expect(assertSpendingPlanOwnedByUser(buildJenniferPlanRow(), OTHER_USER_ID)).toBe(false);
  });

  it("counts bank charges added onto a planned line without changing a separate bank row", () => {
    const planned = expenseItem({
      id: "planned-dining",
      category: "Dining Out",
      actual_amount: null,
    });
    const bankRow = expenseItem({
      id: "bank-gas",
      category: "Gas",
      actual_amount: 40,
    });

    const withBank = withLinkedBankSpend([planned, bankRow], { "planned-dining": 18.5 });
    const view = buildJenniferView(withBank);

    expect(planned.actual_amount).toBeNull();
    expect(view.categories.find((row) => row.category === "Dining Out")?.spent).toBeCloseTo(18.5, 2);
    expect(view.categories.find((row) => row.category === "Gas")?.spent).toBeCloseTo(40, 2);
  });

  it("counts a partial bank charge on a planned expense in the spending plan", () => {
    const planned = expenseItem({
      id: "shopping-plan",
      category: "Shopping",
      actual_amount: null,
      transaction_date: "2026-08-05",
    });
    const [withBank] = withLinkedBankSpend([planned], { "shopping-plan": 75 });
    const view = buildJenniferView(withBank ? [withBank] : []);

    expect(planned.actual_amount).toBeNull();
    expect(view.categories.find((row) => row.category === "Shopping")?.spent).toBe(75);
  });

  it("adds linked bank charges on top of a typed actual", () => {
    const [item] = withLinkedBankSpend(
      [expenseItem({ id: "line", category: "Shopping", actual_amount: 10 })],
      { line: 5 },
    );

    expect(item?.actual_amount).toBe(15);
  });

  it("ignores non-expense and zero-actual rows", () => {
    expect(
      isCountableSpendingPlanExpense(
        expenseItem({ id: "a", type: "bill", actual_amount: 50 }),
        TEST_USER_ID,
      ),
    ).toBe(false);
    expect(
      isCountableSpendingPlanExpense(
        expenseItem({ id: "b", actual_amount: 0 }),
        TEST_USER_ID,
      ),
    ).toBe(false);
  });
});
