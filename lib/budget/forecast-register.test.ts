import { describe, expect, it } from "vitest";
import { applySpendingPlanReservations } from "@/lib/budget/spending-plan-ledger-reservations";
import {
  buildBudgetForecastView,
  classifyBudgetItem,
  computeExpenseCategoryReserve,
  computeIncomeRowRemainingExpected,
  buildClearedRegister,
} from "@/lib/budget/forecast-register";
import { buildLedger } from "@/lib/budget/utils";
import { overlayLinkedSpend } from "@/lib/plaid/review";
import type { BudgetItem } from "@/lib/types/budget";
import type { SpendingPlanView } from "@/lib/types/spending-plan-ui";
import {
  buildJenniferView,
  buildKidBirthdaysView,
  buildKidsView,
  KID_BIRTHDAYS_PLAN_ID,
  TEST_CYCLE,
  TEST_TODAY,
  TEST_USER_ID,
} from "@/lib/spending-plan/test-fixtures";
import {
  computeFlexibleSpendingMetrics,
  getSpendingPlanFlexibleRemainingForForecast,
  getSpendingPlanFlexibleSpendingLeft,
} from "@/lib/spending-plan/utils";

function buildSamSpendingPlanView(): SpendingPlanView {
  return {
    id: "plan-sam",
    userId: "11111111-1111-1111-1111-111111111111",
    name: "Sam Spending Plan",
    status: "active",
    frequency: "every_2_weeks",
    cycleStartDate: TEST_CYCLE.start,
    cycleEndDate: TEST_CYCLE.end,
    categories: [
      {
        id: "sam-coffee",
        category: "Coffee",
        budget: 80,
        spent: 25,
        includedInTodaysPace: true,
        categoryId: null,
      },
      {
        id: "sam-books",
        category: "Books",
        budget: 40,
        spent: 10,
        includedInTodaysPace: false,
        categoryId: null,
      },
    ],
    recentSpending: [],
    paceStatus: "on_pace",
  };
}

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

describe("forecast register", () => {
  it("cleared transaction changes Current Bank Balance but not forecast twice", () => {
    const items = [
      makeItem({
        id: "shop-budget",
        name: "Shopping",
        category: "Shopping",
        type: "expense",
        budget_amount: 65,
        transaction_date: "2026-08-01",
      }),
      makeItem({
        id: "shop-tx",
        name: "Store",
        category: "Shopping",
        type: "expense",
        budget_amount: 0,
        actual_amount: 30,
        paid: true,
        transaction_date: "2026-08-05",
      }),
    ];

    const beginning = 500;
    const { summary } = buildLedger(beginning, items);
    const view = buildBudgetForecastView(beginning, items);

    expect(summary.currentActualBalance).toBe(470);
    expect(view.currentBankBalance).toBe(470);
    expect(view.forecastEndingBalance).toBe(435);

    const reserveLine = view.forecastLines.find((line) =>
      line.label.includes("Remaining Budget"),
    );
    expect(reserveLine?.forecastDelta).toBe(-35);
  });

  it("another $15 cleared drops bank and reserve while forecast ending stays consistent", () => {
    const beginning = 500;
    const afterFirst = [
      makeItem({
        id: "shop-budget",
        name: "Shopping",
        category: "Shopping",
        type: "expense",
        budget_amount: 65,
        transaction_date: "2026-08-01",
      }),
      makeItem({
        id: "shop-1",
        name: "Store A",
        category: "Shopping",
        type: "expense",
        budget_amount: 0,
        actual_amount: 30,
        paid: true,
        transaction_date: "2026-08-05",
      }),
    ];
    const afterSecond = [
      ...afterFirst,
      makeItem({
        id: "shop-2",
        name: "Store B",
        category: "Shopping",
        type: "expense",
        budget_amount: 0,
        actual_amount: 15,
        paid: true,
        transaction_date: "2026-08-10",
      }),
    ];

    const firstView = buildBudgetForecastView(beginning, afterFirst);
    const secondView = buildBudgetForecastView(beginning, afterSecond);

    expect(firstView.forecastEndingBalance).toBe(435);
    expect(secondView.currentBankBalance).toBe(455);
    expect(secondView.forecastEndingBalance).toBe(435);
    expect(computeExpenseCategoryReserve("Shopping", afterSecond).remainingReserve).toBe(20);
  });

  it("uncleared camper payment reduces forecast only", () => {
    const items = [
      makeItem({
        id: "camper",
        name: "Camper Payment",
        category: "Recreation",
        type: "bill",
        budget_amount: 250,
        transaction_date: "2026-08-20",
      }),
    ];
    const beginning = 1000;
    const { summary } = buildLedger(beginning, items);
    const view = buildBudgetForecastView(beginning, items);

    expect(summary.currentActualBalance).toBe(1000);
    expect(view.forecastEndingBalance).toBe(750);
    const camperLine = view.forecastLines.find((line) => line.label === "Camper Payment");
    expect(camperLine?.interactionType).toBe("real_item");
    expect(camperLine?.budgetItemId).toBe("camper");
  });

  it("$65 Shopping with $80 cleared creates $0 reserve and over by $15", () => {
    const items = [
      makeItem({
        id: "shop-budget",
        name: "Shopping",
        category: "Shopping",
        type: "expense",
        budget_amount: 65,
        transaction_date: "2026-08-01",
      }),
      makeItem({
        id: "shop-tx",
        name: "Spree",
        category: "Shopping",
        type: "expense",
        budget_amount: 0,
        actual_amount: 80,
        paid: true,
        transaction_date: "2026-08-03",
      }),
    ];

    const audit = computeExpenseCategoryReserve("Shopping", items);
    expect(audit.remainingReserve).toBe(0);
    expect(audit.overBy).toBe(15);

    const view = buildBudgetForecastView(200, items);
    expect(view.currentBankBalance).toBe(120);
    expect(view.forecastEndingBalance).toBe(120);
    expect(
      view.forecastLines.some(
        (line) => line.overBy === 15 && line.forecastDelta === 0,
      ),
    ).toBe(true);
  });

  it("aggregates several actual rows in one category", () => {
    const items = [
      makeItem({
        id: "dining-budget",
        name: "Dining Out",
        category: "Dining Out",
        type: "expense",
        budget_amount: 100,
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

    const view = buildBudgetForecastView(1000, items);
    expect(view.currentBankBalance).toBeCloseTo(953.28, 2);
    expect(view.forecastEndingBalance).toBe(900);
  });

  it("uncleared income adds only remaining expected income", () => {
    const items = [
      makeItem({
        id: "pay-budget",
        name: "Paycheck",
        category: "Salary",
        type: "income",
        budget_amount: 5000,
        transaction_date: "2026-07-01",
      }),
    ];

    const view = buildBudgetForecastView(500, items);
    expect(view.currentBankBalance).toBe(500);
    expect(view.forecastEndingBalance).toBe(5500);
  });

  it("received income is not added twice (same row)", () => {
    const items = [
      makeItem({
        id: "pay-received",
        name: "Paycheck",
        category: "Salary",
        type: "income",
        budget_amount: 5000,
        actual_amount: 5000,
        paid: true,
        transaction_date: "2026-07-01",
      }),
    ];

    const view = buildBudgetForecastView(500, items);
    expect(view.currentBankBalance).toBe(5500);
    expect(view.forecastEndingBalance).toBe(5500);
    expect(view.forecastLines.filter((line) => line.kind === "scheduled_income")).toHaveLength(
      0,
    );
  });

  it("two Bookkeeping income rows: over-budget cleared row does not zero unpaid row", () => {
    const beginning = 2000;
    const items = [
      makeItem({
        id: "book-1",
        name: "Bookkeeping client A",
        category: "Bookkeeping",
        type: "income",
        budget_amount: 800,
        actual_amount: 1346,
        paid: true,
        transaction_date: "2026-08-01",
      }),
      makeItem({
        id: "book-2",
        name: "Bookkeeping client B",
        category: "Bookkeeping",
        type: "income",
        budget_amount: 120,
        actual_amount: 0,
        paid: false,
        transaction_date: "2026-08-15",
      }),
    ];

    expect(computeIncomeRowRemainingExpected(items[0]!)).toBe(0);
    expect(computeIncomeRowRemainingExpected(items[1]!)).toBe(120);

    const view = buildBudgetForecastView(beginning, items);
    expect(view.currentBankBalance).toBeCloseTo(2000 + 1346, 2);

    const incomeLines = view.forecastLines.filter((line) => line.kind === "scheduled_income");
    expect(incomeLines).toHaveLength(1);
    expect(incomeLines[0]?.forecastDelta).toBe(120);
    expect(incomeLines[0]?.label).toBe("Bookkeeping client B");
    expect(incomeLines[0]?.interactionType).toBe("real_item");
    expect(incomeLines[0]?.budgetItemId).toBe("book-2");
    expect(view.forecastEndingBalance).toBeCloseTo(beginning + 1346 + 120, 2);
  });

  it("forecasts partial remaining on same income row", () => {
    const items = [
      makeItem({
        id: "pay-partial",
        name: "Retainer",
        category: "Consulting",
        type: "income",
        budget_amount: 2380,
        actual_amount: 2352.48,
        paid: true,
        transaction_date: "2026-08-10",
      }),
    ];

    const view = buildBudgetForecastView(100, items);
    expect(computeIncomeRowRemainingExpected(items[0]!)).toBeCloseTo(27.52, 2);
    const line = view.forecastLines.find((l) => l.kind === "scheduled_income");
    expect(line?.forecastDelta).toBeCloseTo(27.52, 2);
    expect(line?.isCalculatedReserve).toBe(true);
    expect(view.currentBankBalance).toBeCloseTo(2452.48, 2);
    expect(view.forecastEndingBalance).toBeCloseTo(2480, 2);
  });

  it("budget-zero received income row adds no forecast", () => {
    const items = [
      makeItem({
        id: "deposit-only",
        name: "Misc deposit",
        category: "Bookkeeping",
        type: "income",
        budget_amount: 0,
        actual_amount: 500,
        paid: true,
        transaction_date: "2026-08-03",
      }),
    ];

    expect(computeIncomeRowRemainingExpected(items[0]!)).toBe(0);
    const view = buildBudgetForecastView(100, items);
    expect(view.forecastLines.filter((line) => line.kind === "scheduled_income")).toHaveLength(0);
    expect(view.forecastEndingBalance).toBe(600);
  });

  it("expense category aggregation remains unchanged", () => {
    const items = [
      makeItem({
        id: "shop-budget",
        name: "Shopping",
        category: "Shopping",
        type: "expense",
        budget_amount: 65,
        transaction_date: "2026-08-01",
      }),
      makeItem({
        id: "shop-tx",
        name: "Store",
        category: "Shopping",
        type: "expense",
        budget_amount: 0,
        actual_amount: 30,
        paid: true,
        transaction_date: "2026-08-05",
      }),
    ];

    const reserve = computeExpenseCategoryReserve("Shopping", items);
    expect(reserve.categoryBudget).toBe(65);
    expect(reserve.clearedSpending).toBe(30);
    expect(reserve.remainingReserve).toBe(35);
  });

  it("classifies category envelope vs scheduled expense rows", () => {
    const planRow = makeItem({
      id: "gas-plan",
      name: "Gas",
      category: "Gas",
      type: "expense",
      budget_amount: 100,
    });
    const pending = makeItem({
      id: "gas-pending",
      name: "Shell",
      category: "Gas",
      type: "expense",
      budget_amount: 0,
      actual_amount: 42,
    });
    const gymApp = makeItem({
      id: "gym",
      name: "Gym app",
      category: "Health",
      type: "expense",
      budget_amount: 29.99,
    });

    expect(classifyBudgetItem(planRow)).toBe("category_planning");
    expect(classifyBudgetItem(pending)).toBe("pending_transaction");
    expect(classifyBudgetItem(gymApp)).toBe("scheduled_expense");
  });

  it("Camper Payment/Borrow is a dated editable forecast deduction", () => {
    const beginning = 1200;
    const camper = makeItem({
      id: "camper-borrow",
      name: "Camper Payment/Borrow",
      category: "Recreation",
      type: "expense",
      budget_amount: 350,
      transaction_date: "2026-08-18",
    });
    const view = buildBudgetForecastView(beginning, [camper]);

    expect(classifyBudgetItem(camper)).toBe("scheduled_expense");
    const line = view.forecastLines.find((row) => row.budgetItemId === "camper-borrow");
    expect(line?.interactionType).toBe("real_item");
    expect(line?.transactionDate).toBe("2026-08-18");
    expect(line?.forecastDelta).toBe(-350);
    expect(view.currentBankBalance).toBe(beginning);
    expect(view.forecastEndingBalance).toBe(850);
  });

  it("Mom & Dad – repay is a dated editable forecast deduction", () => {
    const beginning = 800;
    const repay = makeItem({
      id: "mom-dad",
      name: "Mom & Dad – repay",
      category: "Family",
      type: "expense",
      budget_amount: 200,
      transaction_date: "2026-08-22",
    });
    const view = buildBudgetForecastView(beginning, [repay]);
    const line = view.forecastLines.find((row) => row.budgetItemId === "mom-dad");
    expect(line?.interactionType).toBe("real_item");
    expect(line?.forecastDelta).toBe(-200);
    expect(view.forecastEndingBalance).toBe(600);
  });

  it("Gym app is a dated editable forecast deduction", () => {
    const beginning = 500;
    const gym = makeItem({
      id: "gym-app",
      name: "Gym app",
      category: "Subscriptions",
      type: "expense",
      budget_amount: 44,
      transaction_date: "2026-08-09",
    });
    const view = buildBudgetForecastView(beginning, [gym]);
    const line = view.forecastLines.find((row) => row.budgetItemId === "gym-app");
    expect(line?.interactionType).toBe("real_item");
    expect(line?.forecastDelta).toBe(-44);
  });

  it("Shopping budget becomes a calculated remaining-category reserve, not a bottom plan row", () => {
    const beginning = 1000;
    const shopping = makeItem({
      id: "shop-envelope",
      name: "Shopping",
      category: "Shopping",
      type: "expense",
      budget_amount: 65,
      transaction_date: "2026-08-01",
    });
    const view = buildBudgetForecastView(beginning, [shopping]);

    expect(classifyBudgetItem(shopping)).toBe("category_planning");
    expect(
      view.forecastLines.some((line) => line.budgetItemId === "shop-envelope"),
    ).toBe(false);
    const reserve = view.forecastLines.find((line) =>
      line.label.includes("Shopping") && line.label.includes("Remaining Budget"),
    );
    expect(reserve?.interactionType).toBe("category_reserve");
    expect(reserve?.forecastDelta).toBe(-65);
  });

  it("real bills are scheduled forecast items, not category planning", () => {
    const bill = makeItem({
      id: "internet",
      name: "Internet",
      category: "Utilities",
      type: "bill",
      budget_amount: 80,
      transaction_date: "2026-08-12",
    });
    expect(classifyBudgetItem(bill)).toBe("scheduled_bill");
    const view = buildBudgetForecastView(500, [bill]);
    expect(view.forecastLines.find((line) => line.budgetItemId === "internet")).toBeDefined();
  });

  it("preserves exact cents on combined budget and actual row", () => {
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

    const view = buildBudgetForecastView(329.35, items);
    expect(view.currentBankBalance).toBeCloseTo(239.8, 2);
    expect(view.forecastEndingBalance).toBeCloseTo(229.35, 2);
  });

  it("keeps stable row order for forecast lines", () => {
    const items = [
      makeItem({
        id: "b-later",
        name: "Internet",
        category: "Utilities",
        type: "bill",
        budget_amount: 80,
        transaction_date: "2026-08-20",
      }),
      makeItem({
        id: "a-earlier",
        name: "Paycheck",
        category: "Salary",
        type: "income",
        budget_amount: 2000,
        transaction_date: "2026-08-05",
      }),
    ];

    const view = buildBudgetForecastView(100, items);
    const dates = view.forecastLines
      .filter((line) => line.transactionDate)
      .map((line) => line.transactionDate!);
    expect(dates).toEqual(["2026-08-05", "2026-08-20"]);
  });

  it("buildLedger projected ending equals Current Bank Balance only", () => {
    const items = [
      makeItem({
        id: "gas-budget",
        name: "Gas",
        category: "Gas",
        type: "expense",
        budget_amount: 200,
        transaction_date: "2026-07-01",
      }),
    ];
    const { summary } = buildLedger(1000, items);
    expect(summary.projectedEndingBalance).toBe(summary.currentActualBalance);
    expect(summary.currentActualBalance).toBe(1000);
  });

  it("cleared register only includes paid rows", () => {
    const items = [
      makeItem({
        id: "paid",
        name: "Paid",
        category: "Shopping",
        type: "expense",
        budget_amount: 0,
        actual_amount: 10,
        paid: true,
        transaction_date: "2026-08-01",
      }),
      makeItem({
        id: "open",
        name: "Open",
        category: "Shopping",
        type: "expense",
        budget_amount: 0,
        actual_amount: 5,
        paid: false,
        transaction_date: "2026-08-02",
      }),
    ];
    const cleared = buildClearedRegister(100, items);
    expect(cleared).toHaveLength(1);
    expect(cleared[0]!.currentBankBalance).toBe(90);
  });

  it("includes pending savings transfer with budget $0 and actual $350 in forecast", () => {
    const beginning = 1000;
    const transfer = makeItem({
      id: "xfer-emergency",
      name: "Emergency Fund",
      category: "Savings Transfer",
      type: "savings",
      budget_amount: 0,
      actual_amount: 350,
      savings_account_id: "savings-acct-1",
      savings_direction: "to_savings",
      paid: false,
      transaction_date: "2026-08-10",
    });
    const items = [transfer];

    expect(classifyBudgetItem(transfer)).toBe("savings_transfer");

    const { summary } = buildLedger(beginning, items);
    expect(summary.currentActualBalance).toBe(1000);

    const view = buildBudgetForecastView(beginning, items);
    expect(view.currentBankBalance).toBe(1000);

    const line = view.forecastLines.find((row) => row.budgetItemId === "xfer-emergency");
    expect(line).toBeDefined();
    expect(line?.interactionType).toBe("real_item");
    expect(line?.forecastDelta).toBe(-350);
    expect(line?.forecastRunningBalance).toBe(650);
    expect(view.forecastEndingBalance).toBe(650);

    const reserveLines = view.forecastLines.filter(
      (row) => row.interactionType === "category_reserve",
    );
    expect(reserveLines).toHaveLength(0);
  });

  it("cleared savings transfer updates bank balance and drops future forecast deduction", () => {
    const beginning = 1000;
    const uncleared = makeItem({
      id: "xfer-emergency",
      name: "Emergency Fund",
      category: "Savings Transfer",
      type: "savings",
      budget_amount: 0,
      actual_amount: 350,
      savings_account_id: "savings-acct-1",
      savings_direction: "to_savings",
      paid: false,
      transaction_date: "2026-08-10",
    });

    const pendingView = buildBudgetForecastView(beginning, [uncleared]);
    expect(pendingView.forecastEndingBalance).toBe(650);

    const cleared = { ...uncleared, paid: true };
    const { summary } = buildLedger(beginning, [cleared]);
    expect(summary.currentActualBalance).toBe(650);

    const clearedView = buildBudgetForecastView(beginning, [cleared]);
    expect(clearedView.currentBankBalance).toBe(650);
    expect(
      clearedView.forecastLines.some((row) => row.budgetItemId === "xfer-emergency"),
    ).toBe(false);
    expect(clearedView.forecastEndingBalance).toBe(650);
  });

  it("pending expense with budget $0 and actual uses getCheckingLedgerDelta in forecast", () => {
    const beginning = 500;
    const pending = makeItem({
      id: "coffee",
      name: "Coffee Shop",
      category: "Dining Out",
      type: "expense",
      budget_amount: 0,
      actual_amount: 12.5,
      paid: false,
      transaction_date: "2026-08-06",
    });
    const view = buildBudgetForecastView(beginning, [pending]);
    const line = view.forecastLines.find((row) => row.id === "coffee");
    expect(line?.forecastDelta).toBe(-12.5);
    expect(view.currentBankBalance).toBe(500);
    expect(view.forecastEndingBalance).toBe(487.5);
  });

  it("uncleared loan-linked expense with actual only appears as real forecast row", () => {
    const beginning = 2000;
    const payment = makeItem({
      id: "car-loan",
      name: "Car payment",
      category: "Auto Loan",
      type: "expense",
      budget_amount: 0,
      actual_amount: 425,
      loan_id: "loan-1",
      paid: false,
      transaction_date: "2026-08-12",
    });
    expect(classifyBudgetItem(payment)).toBe("pending_transaction");

    const view = buildBudgetForecastView(beginning, [payment]);
    const line = view.forecastLines.find((row) => row.budgetItemId === "car-loan");
    expect(line?.interactionType).toBe("real_item");
    expect(line?.forecastDelta).toBe(-425);
    expect(view.forecastEndingBalance).toBe(1575);
  });
});

describe("forecast register with Spending Plan", () => {
  it("flexible pool matches total budget minus total spend for $147 example", () => {
    const plan = buildJenniferView([
      {
        id: "e1",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Everything Else",
        type: "expense",
        actual_amount: 100,
        transaction_date: "2026-08-05",
      },
      {
        id: "e2",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Dining Out",
        type: "expense",
        actual_amount: 40,
        transaction_date: "2026-08-05",
      },
      {
        id: "e3",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Shopping",
        type: "expense",
        actual_amount: 38,
        transaction_date: "2026-08-05",
      },
    ]);
    expect(getSpendingPlanFlexibleRemainingForForecast(plan)).toBe(147);
  });

  it("active flexible remaining $147 creates one forecast row and reduces ending balance", () => {
    const plan = buildJenniferView([
      {
        id: "e1",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Everything Else",
        type: "expense",
        actual_amount: 100,
        transaction_date: "2026-08-05",
      },
      {
        id: "e2",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Dining Out",
        type: "expense",
        actual_amount: 40,
        transaction_date: "2026-08-05",
      },
      {
        id: "e3",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Shopping",
        type: "expense",
        actual_amount: 38,
        transaction_date: "2026-08-05",
      },
    ]);

    const view = buildBudgetForecastView(300, [], plan, TEST_TODAY);
    const flexibleLine = view.forecastLines.find(
      (line) => line.kind === "spending_plan_flexible_reserve",
    );
    expect(flexibleLine?.label).toContain("Flexible Spending Remaining");
    expect(flexibleLine?.forecastDelta).toBe(-147);
    expect(flexibleLine?.interactionType).toBe("spending_plan_reserve");
    expect(flexibleLine?.spendingPlanId).toBe(plan.id);
    expect(flexibleLine?.cycleDateRangeLabel).toContain("Cycle:");
    expect(flexibleLine?.forecastRunningBalance).toBe(153);
    expect(view.forecastEndingBalance).toBe(153);
    expect(view.forecastEndingBalance).toBe(
      view.forecastLines[view.forecastLines.length - 1]?.forecastRunningBalance,
    );
  });

  it("hides combined flexible reserve when flexible remaining is zero", () => {
    const plan = buildJenniferView([
      {
        id: "e1",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Everything Else",
        type: "expense",
        actual_amount: 250,
        transaction_date: "2026-08-05",
      },
      {
        id: "e2",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Dining Out",
        type: "expense",
        actual_amount: 80,
        transaction_date: "2026-08-05",
      },
      {
        id: "e3",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Shopping",
        type: "expense",
        actual_amount: 80,
        transaction_date: "2026-08-05",
      },
    ]);
    expect(getSpendingPlanFlexibleRemainingForForecast(plan)).toBe(0);
    const view = buildBudgetForecastView(500, [], plan, TEST_TODAY);
    expect(
      view.forecastLines.some((line) => line.kind === "spending_plan_flexible_reserve"),
    ).toBe(false);
  });

  it("uses one flexible-pool reserve instead of per-category flexible reserves", () => {
    const plan = buildJenniferView([
      {
        id: "e1",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Everything Else",
        type: "expense",
        actual_amount: 100,
        transaction_date: "2026-08-05",
      },
      {
        id: "e2",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Dining Out",
        type: "expense",
        actual_amount: 40,
        transaction_date: "2026-08-05",
      },
      {
        id: "e3",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Shopping",
        type: "expense",
        actual_amount: 80,
        transaction_date: "2026-08-05",
      },
      {
        id: "e4",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Gas",
        category: "Gas",
        type: "expense",
        actual_amount: 43.2,
        transaction_date: "2026-08-02",
      },
    ]);

    expect(getSpendingPlanFlexibleRemainingForForecast(plan)).toBe(105);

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
        id: "ee-tx",
        name: "Misc",
        category: "Everything Else",
        type: "expense",
        budget_amount: 0,
        actual_amount: 100,
        paid: true,
        transaction_date: "2026-08-05",
      }),
      makeItem({
        id: "dining",
        name: "Dining Out",
        category: "Dining Out",
        type: "expense",
        budget_amount: 60,
        transaction_date: "2026-08-01",
      }),
      makeItem({
        id: "dining-tx",
        name: "Restaurant",
        category: "Dining Out",
        type: "expense",
        budget_amount: 0,
        actual_amount: 40,
        paid: true,
        transaction_date: "2026-08-05",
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
        id: "shop-tx",
        name: "Store",
        category: "Shopping",
        type: "expense",
        budget_amount: 0,
        actual_amount: 80,
        paid: true,
        transaction_date: "2026-08-05",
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

    const view = buildBudgetForecastView(1000, items, plan, TEST_TODAY);

    const sumOfNonnegativeCategoryReserves = ["Everything Else", "Dining Out", "Shopping"].reduce(
      (sum, category) => {
        const audit = computeExpenseCategoryReserve(category, items);
        return sum + audit.remainingReserve;
      },
      0,
    );
    expect(sumOfNonnegativeCategoryReserves).toBeCloseTo(120, 2);
    expect(getSpendingPlanFlexibleRemainingForForecast(plan)).toBe(105);

    const flexibleLine = view.forecastLines.find((line) =>
      line.label.includes("Flexible Spending Remaining"),
    );
    expect(flexibleLine?.forecastDelta).toBe(-105);
    expect(flexibleLine?.interactionType).toBe("spending_plan_reserve");
    expect(
      view.forecastLines.some(
        (line) =>
          line.interactionType === "category_reserve" &&
          ["Everything Else", "Dining Out", "Shopping"].includes(line.category),
      ),
    ).toBe(false);

    const gasLine = view.forecastLines.find((line) => line.label.includes("Gas Remaining"));
    expect(gasLine?.forecastDelta).toBeCloseTo(-56.8, 2);
  });

  it("uses one combined flexible reserve per active plan, not per-category reserves for pace categories", () => {
    const jennifer = buildJenniferView([
      {
        id: "e1",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Everything Else",
        type: "expense",
        actual_amount: 100,
        transaction_date: "2026-08-05",
      },
      {
        id: "e2",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Dining Out",
        type: "expense",
        actual_amount: 40,
        transaction_date: "2026-08-05",
      },
    ]);
    const sam = buildSamSpendingPlanView();
    const items = [
      makeItem({
        id: "coffee-budget",
        name: "Coffee",
        category: "Coffee",
        type: "expense",
        budget_amount: 80,
        transaction_date: "2026-08-01",
      }),
      makeItem({
        id: "books-budget",
        name: "Books",
        category: "Books",
        type: "expense",
        budget_amount: 40,
        actual_amount: 10,
        paid: true,
        transaction_date: "2026-08-03",
      }),
    ];

    const primaryPlanOnly = buildBudgetForecastView(1000, items, jennifer, TEST_TODAY);
    expect(
      primaryPlanOnly.forecastLines.some(
        (line) =>
          line.interactionType === "category_reserve" &&
          line.category === "Coffee" &&
          line.label.includes("Remaining Budget"),
      ),
    ).toBe(true);

    const bothPlans = buildBudgetForecastView(1000, items, [jennifer, sam], TEST_TODAY);
    const flexibleLines = bothPlans.forecastLines.filter(
      (line) => line.kind === "spending_plan_flexible_reserve",
    );
    expect(flexibleLines).toHaveLength(2);
    expect(flexibleLines.some((line) => line.label.includes("Jennifer"))).toBe(true);
    expect(flexibleLines.some((line) => line.label.includes("Sam"))).toBe(true);
    expect(flexibleLines.find((line) => line.label.includes("Sam"))?.forecastDelta).toBe(-55);

    expect(
      bothPlans.forecastLines.some(
        (line) =>
          line.interactionType === "category_reserve" &&
          line.category === "Coffee" &&
          line.label.includes("Remaining Budget"),
      ),
    ).toBe(false);
    expect(
      bothPlans.forecastLines.some(
        (line) =>
          line.interactionType === "spending_plan_reserve" &&
          line.label.includes("Books Remaining"),
      ),
    ).toBe(true);
    expect(
      bothPlans.forecastLines.some(
        (line) =>
          line.interactionType === "category_reserve" &&
          ["Everything Else", "Dining Out", "Shopping"].includes(line.category) &&
          line.label.includes("Remaining Budget"),
      ),
    ).toBe(false);
  });

  it("each active plan flexible reserve uses flexibleRemaining (Jennifer $147, Kids $135)", () => {
    const jenniferLedgerSpend = [
      makeItem({
        id: "j-e1",
        user_id: TEST_USER_ID,
        name: "Purchase",
        category: "Everything Else",
        type: "expense",
        budget_amount: 0,
        actual_amount: 100,
        paid: true,
        transaction_date: "2026-08-05",
      }),
      makeItem({
        id: "j-e2",
        user_id: TEST_USER_ID,
        name: "Purchase",
        category: "Dining Out",
        type: "expense",
        budget_amount: 0,
        actual_amount: 40,
        paid: true,
        transaction_date: "2026-08-05",
      }),
      makeItem({
        id: "j-e3",
        user_id: TEST_USER_ID,
        name: "Purchase",
        category: "Shopping",
        type: "expense",
        budget_amount: 0,
        actual_amount: 38,
        paid: true,
        transaction_date: "2026-08-05",
      }),
    ];
    const kidsLedgerSpend = [
      makeItem({
        id: "k-e1",
        user_id: TEST_USER_ID,
        name: "Toy store",
        category: "Kids Fun",
        type: "expense",
        budget_amount: 0,
        actual_amount: 40,
        paid: true,
        transaction_date: "2026-08-04",
      }),
      makeItem({
        id: "k-e2",
        user_id: TEST_USER_ID,
        name: "Snacks",
        category: "Kids Fun",
        type: "expense",
        budget_amount: 0,
        actual_amount: 25,
        paid: true,
        transaction_date: "2026-08-06",
      }),
    ];
    const items = [...jenniferLedgerSpend, ...kidsLedgerSpend];

    const jennifer = buildJenniferView(
      jenniferLedgerSpend.map((item) => ({
        id: item.id,
        user_id: TEST_USER_ID,
        name: item.name,
        category: item.category,
        type: item.type,
        actual_amount: item.actual_amount,
        transaction_date: item.transaction_date,
      })),
    );
    const kids = buildKidsView(
      kidsLedgerSpend.map((item) => ({
        id: item.id,
        user_id: TEST_USER_ID,
        name: item.name,
        category: item.category,
        type: item.type,
        actual_amount: item.actual_amount,
        transaction_date: item.transaction_date,
      })),
    );
    const plans = [jennifer, kids];

    expect(computeFlexibleSpendingMetrics(jennifer)).toEqual({
      flexibleBudget: 325,
      flexibleSpent: 178,
      flexibleRemaining: 147,
    });
    expect(computeFlexibleSpendingMetrics(kids)).toEqual({
      flexibleBudget: 200,
      flexibleSpent: 65,
      flexibleRemaining: 135,
    });

    const { forecastView } = applySpendingPlanReservations(
      2000,
      items,
      jennifer,
      TEST_TODAY,
      plans,
    );

    const flexibleLines = forecastView.forecastLines.filter(
      (line) => line.kind === "spending_plan_flexible_reserve",
    );
    expect(flexibleLines).toHaveLength(2);

    const jenniferLine = flexibleLines.find((line) => line.label.includes("Jennifer"));
    const kidsLine = flexibleLines.find((line) => line.label.includes("Kids"));
    expect(jenniferLine?.forecastDelta).toBe(-147);
    expect(kidsLine?.forecastDelta).toBe(-135);
    expect(jenniferLine?.forecastDelta).not.toBe(-178);
    expect(kidsLine?.forecastDelta).not.toBe(-65);

    expect(
      forecastView.forecastLines.some(
        (line) =>
          line.kind === "category_expense_reserve" &&
          (line.category === "Kids Fun" ||
            ["Everything Else", "Dining Out", "Shopping"].includes(line.category)),
      ),
    ).toBe(false);

    expect(forecastView.forecastEndingBalance).toBe(
      forecastView.forecastAnchorBankBalance - 147 - 135,
    );
  });

  it("Kid Birthdays flexibleRemaining 151.14 → forecastDelta -151.14 (not flexibleBudget 378.22)", () => {
    const kidBirthdays = buildKidBirthdaysView();
    expect(kidBirthdays.id).toBe(KID_BIRTHDAYS_PLAN_ID);
    const metrics = computeFlexibleSpendingMetrics(kidBirthdays);
    expect(metrics.flexibleBudget).toBeCloseTo(378.22, 2);
    expect(metrics.flexibleSpent).toBeCloseTo(227.08, 2);
    expect(getSpendingPlanFlexibleSpendingLeft(kidBirthdays)).toBeCloseTo(151.14, 2);

    const jennifer = buildJenniferView([]);
    const monthLedgerMissingCycleSpend: BudgetItem[] = [
      makeItem({
        id: "rent",
        name: "Rent",
        category: "Housing",
        type: "expense",
        budget_amount: 2000,
        transaction_date: "2026-08-01",
      }),
    ];

    const { forecastView } = applySpendingPlanReservations(
      3000,
      monthLedgerMissingCycleSpend,
      jennifer,
      TEST_TODAY,
      [jennifer, kidBirthdays],
    );

    const kbLine = forecastView.forecastLines.find(
      (line) =>
        line.kind === "spending_plan_flexible_reserve" &&
        line.spendingPlanId === KID_BIRTHDAYS_PLAN_ID,
    );
    expect(kbLine?.forecastDelta).toBeCloseTo(-151.14, 2);
    expect(kbLine?.forecastDelta).not.toBeCloseTo(-378.22, 2);

    expect(
      forecastView.forecastLines.filter(
        (line) => line.kind === "spending_plan_flexible_reserve",
      ),
    ).toHaveLength(2);
  });

  it("Kid Birthdays tracked categories are excluded from flexible pool deduction", () => {
    const kidBirthdays = buildKidBirthdaysView([
      {
        id: "kb-spend-1",
        user_id: TEST_USER_ID,
        name: "Gift",
        category: "Birthday Gifts",
        type: "expense",
        actual_amount: 150,
        transaction_date: "2026-08-03",
      },
      {
        id: "kb-spend-2",
        user_id: TEST_USER_ID,
        name: "Party",
        category: "Party Supplies",
        type: "expense",
        actual_amount: 77.08,
        transaction_date: "2026-08-05",
      },
      {
        id: "kb-card",
        user_id: TEST_USER_ID,
        name: "Card",
        category: "Birthday Cards",
        type: "expense",
        actual_amount: 12,
        transaction_date: "2026-08-04",
      },
    ]);

    const items = [
      makeItem({
        id: "cards-budget",
        name: "Birthday Cards",
        category: "Birthday Cards",
        type: "expense",
        budget_amount: 40,
        transaction_date: "2026-08-01",
      }),
    ];

    const view = buildBudgetForecastView(1000, items, [kidBirthdays], TEST_TODAY);
    const flexibleLine = view.forecastLines.find(
      (line) => line.spendingPlanId === KID_BIRTHDAYS_PLAN_ID && line.kind === "spending_plan_flexible_reserve",
    );
    expect(flexibleLine?.forecastDelta).toBeCloseTo(-151.14, 2);

    const trackedLine = view.forecastLines.find((line) =>
      line.label.includes("Birthday Cards Remaining"),
    );
    expect(trackedLine?.forecastDelta).toBeCloseTo(-28, 2);
    expect(trackedLine?.spendingPlanId).toBe(KID_BIRTHDAYS_PLAN_ID);
  });

  it("reduces flexible pool when Shopping is over budget", () => {
    const plan = buildJenniferView([
      {
        id: "e1",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Everything Else",
        type: "expense",
        actual_amount: 100,
        transaction_date: "2026-08-05",
      },
      {
        id: "e2",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Dining Out",
        type: "expense",
        actual_amount: 40,
        transaction_date: "2026-08-05",
      },
      {
        id: "e3",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Shopping",
        type: "expense",
        actual_amount: 80,
        transaction_date: "2026-08-05",
      },
    ]);

    expect(getSpendingPlanFlexibleRemainingForForecast(plan)).toBe(105);

    const view = buildBudgetForecastView(
      1000,
      [
        makeItem({
          id: "shopping",
          name: "Shopping",
          category: "Shopping",
          type: "expense",
          budget_amount: 65,
          transaction_date: "2026-08-01",
        }),
      ],
      plan,
      TEST_TODAY,
    );

    expect(
      view.forecastLines.find((line) => line.label.includes("Flexible Spending Remaining"))
        ?.forecastDelta,
    ).toBe(-105);
  });

  it("stops reserving after the active cycle ends", () => {
    const plan = buildJenniferView([]);
    const items: BudgetItem[] = [];
    const duringCycle = buildBudgetForecastView(1000, items, plan, TEST_CYCLE.end);
    const afterCycle = buildBudgetForecastView(1000, items, plan, "2026-08-15");

    expect(
      duringCycle.forecastLines.some((line) => line.label.includes("Flexible Spending Remaining")),
    ).toBe(true);
    expect(afterCycle.forecastLines.some((line) => line.label.includes("Flexible Spending Remaining"))).toBe(
      false,
    );
    expect(afterCycle.spendingPlanAudit).toBeNull();
  });

  it("does not double-count category reserve and plan remainder for same category", () => {
    const plan = {
      id: "plan-1",
      userId: TEST_USER_ID,
      name: "Jennifer",
      frequency: "every_2_weeks" as const,
      status: "active" as const,
      cycleStartDate: "2026-08-01",
      cycleEndDate: "2026-08-14",
      recentSpending: [],
      paceStatus: "on_pace" as const,
      categories: [
        {
          id: "shop",
          category: "Shopping",
          budget: 65,
          spent: 30,
          includedInTodaysPace: true,
          categoryId: null,
        },
      ],
    };
    const items = [
      makeItem({
        id: "shop-budget",
        name: "Shopping",
        category: "Shopping",
        type: "expense",
        budget_amount: 65,
        transaction_date: "2026-08-01",
      }),
      makeItem({
        id: "shop-tx",
        name: "Store",
        category: "Shopping",
        type: "expense",
        budget_amount: 0,
        actual_amount: 30,
        paid: true,
        transaction_date: "2026-08-04",
      }),
    ];

    const view = buildBudgetForecastView(500, items, plan, TEST_TODAY);
    expect(view.categoryReserveAudit[0]?.remainingReserve).toBe(35);
    expect(
      view.forecastLines.some(
        (line) =>
          line.interactionType === "category_reserve" && line.category === "Shopping",
      ),
    ).toBe(false);
    const flexibleLine = view.forecastLines.find((line) =>
      line.label.includes("Flexible Spending Remaining"),
    );
    expect(flexibleLine?.forecastDelta).toBe(-35);
    expect(view.spendingPlanAudit?.totalAdditionalProjectedDeduction).toBe(0);
  });

  it("allows future allowance and current flexible pool in the same forecast", () => {
    const plan = buildJenniferView([]);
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
    const view = buildBudgetForecastView(2000, items, plan, TEST_TODAY);
    expect(
      view.forecastLines.some((line) => line.label.includes("Flexible Spending Remaining")),
    ).toBe(true);
    expect(view.forecastLines.some((line) => line.budgetItemId === "allowance-next")).toBe(true);
    expect(view.spendingPlanAudit?.nextCycleAllowance.additionalProjectedDeduction).toBe(0);
  });

  it("August-style allowance in forecast with plan remainder audit", () => {
    const plan = {
      id: "plan-1",
      userId: TEST_USER_ID,
      name: "Jennifer",
      frequency: "every_2_weeks" as const,
      status: "active" as const,
      cycleStartDate: "2026-08-01",
      cycleEndDate: "2026-08-14",
      categories: [
        {
          id: "flex",
          category: "Everything Else",
          budget: 189.96,
          spent: 0,
          includedInTodaysPace: true,
          categoryId: null,
        },
      ],
      recentSpending: [],
      paceStatus: "on_pace" as const,
    };
    const beginning = 1564.15;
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

    const withPlan = applySpendingPlanReservations(beginning, items, plan, TEST_TODAY);
    expect(withPlan.summary.currentActualBalance).toBe(beginning);
    expect(withPlan.spendingPlanReservations?.ledgerProjectedEndingBeforeAdjustments).toBeCloseTo(
      749.19,
      2,
    );
    expect(withPlan.summary.projectedEndingBalance).toBeCloseTo(749.19, 2);
    expect(withPlan.spendingPlanReservations?.totalAdditionalProjectedDeduction).toBe(0);
  });
});

describe("forecast register running balance accumulator", () => {
  it("applies flexible reserve delta to row running balance and ending balance ($300 − $147 → $153)", () => {
    const plan = buildJenniferView([
      {
        id: "e1",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Everything Else",
        type: "expense",
        actual_amount: 100,
        transaction_date: "2026-08-05",
      },
      {
        id: "e2",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Dining Out",
        type: "expense",
        actual_amount: 40,
        transaction_date: "2026-08-05",
      },
      {
        id: "e3",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Shopping",
        type: "expense",
        actual_amount: 38,
        transaction_date: "2026-08-05",
      },
    ]);

    const view = buildBudgetForecastView(300, [], plan, TEST_TODAY);
    const flexibleLine = view.forecastLines.find(
      (line) => line.kind === "spending_plan_flexible_reserve",
    );

    expect(flexibleLine?.forecastDelta).toBe(-147);
    expect(flexibleLine?.forecastRunningBalance).toBe(153);
    expect(view.forecastAnchorBankBalance).toBe(300);
    expect(view.forecastEndingBalance).toBe(153);
    expect(view.spendingPlanAudit?.adjustedProjectedEndingBalance).toBe(153);
    expect(view.spendingPlanAudit?.totalAdditionalProjectedDeduction).toBe(0);
  });

  it("does not use a zero delta on a visible flexible reserve row", () => {
    const plan = buildJenniferView([
      {
        id: "e1",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Everything Else",
        type: "expense",
        actual_amount: 50,
        transaction_date: "2026-08-05",
      },
    ]);
    const view = buildBudgetForecastView(400, [], plan, TEST_TODAY);
    const flexibleLine = view.forecastLines.find(
      (line) => line.kind === "spending_plan_flexible_reserve",
    );
    expect(flexibleLine).toBeDefined();
    expect(flexibleLine!.forecastDelta).not.toBe(0);
    expect(flexibleLine!.forecastRunningBalance).toBe(
      view.forecastAnchorBankBalance + flexibleLine!.forecastDelta,
    );
  });

  it("reduces the accumulator for tracked Gas reserve", () => {
    const plan = buildJenniferView([
      {
        id: "gas-spend",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Fill-up",
        category: "Gas",
        type: "expense",
        actual_amount: 43.2,
        transaction_date: "2026-08-02",
      },
    ]);
    const items = [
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
    const anchor = 500;
    const view = buildBudgetForecastView(anchor, items, plan, TEST_TODAY);
    const gasLine = view.forecastLines.find((line) => line.label.includes("Gas Remaining"));
    expect(gasLine?.forecastDelta).toBeCloseTo(-56.8, 2);
    const gasIndex = view.forecastLines.findIndex((line) => line.id === gasLine?.id);
    expect(gasIndex).toBeGreaterThanOrEqual(0);
    const previousBalance =
      gasIndex === 0
        ? view.forecastAnchorBankBalance
        : view.forecastLines[gasIndex - 1]!.forecastRunningBalance;
    expect(gasLine?.forecastRunningBalance).toBeCloseTo(
      previousBalance + gasLine!.forecastDelta,
      2,
    );
    expect(view.forecastEndingBalance).toBe(
      view.forecastLines[view.forecastLines.length - 1]!.forecastRunningBalance,
    );
  });

  it("leaves the accumulator unchanged for over-budget notice rows (zero delta)", () => {
    const items = [
      makeItem({
        id: "dining-budget",
        name: "Dining Out",
        category: "Dining Out",
        type: "expense",
        budget_amount: 50,
        actual_amount: 65,
        paid: true,
        transaction_date: "2026-08-04",
      }),
    ];
    const view = buildBudgetForecastView(800, items);
    const overLine = view.forecastLines.find(
      (line) => line.overBy !== null && line.overBy > 0 && line.forecastDelta === 0,
    );
    expect(overLine).toBeDefined();
    const overIndex = view.forecastLines.findIndex((line) => line.id === overLine!.id);
    const balanceBeforeOver =
      view.forecastAnchorBankBalance +
      view.forecastLines
        .slice(0, overIndex)
        .reduce((sum, line) => sum + line.forecastDelta, 0);
    expect(overLine!.forecastRunningBalance).toBeCloseTo(balanceBeforeOver, 2);
    const lastLine = view.forecastLines[view.forecastLines.length - 1]!;
    expect(lastLine.forecastRunningBalance).toBe(view.forecastEndingBalance);
  });

  it("does not subtract flexible reserve again in summary after register lines", () => {
    const plan = buildJenniferView([
      {
        id: "e1",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Everything Else",
        type: "expense",
        actual_amount: 100,
        transaction_date: "2026-08-05",
      },
    ]);
    const view = buildBudgetForecastView(1000, [], plan, TEST_TODAY);
    const sumOfDeltas =
      view.forecastAnchorBankBalance +
      view.forecastLines.reduce((sum, line) => sum + line.forecastDelta, 0);
    expect(view.forecastEndingBalance).toBeCloseTo(sumOfDeltas, 2);
    expect(view.spendingPlanAudit?.currentSpendingPlanRemaining.additionalProjectedDeduction).toBe(
      0,
    );
  });

  it("does not reduce flexible forecast delta when a same-cycle allowance budget row exists", () => {
    const plan = buildJenniferView([
      {
        id: "e1",
        user_id: "11111111-1111-1111-1111-111111111111",
        name: "Purchase",
        category: "Everything Else",
        type: "expense",
        actual_amount: 100,
        transaction_date: "2026-08-05",
      },
    ]);
    const flexibleRemaining = getSpendingPlanFlexibleRemainingForForecast(plan);
    const items = [
      makeItem({
        id: "allowance-current",
        name: "Jennifer's Allowance",
        category: "Jennifer's Allowance",
        type: "expense",
        budget_amount: flexibleRemaining,
        transaction_date: TEST_CYCLE.start,
      }),
    ];
    const view = buildBudgetForecastView(1000, items, plan, TEST_TODAY);
    const flexibleLine = view.forecastLines.find(
      (line) => line.kind === "spending_plan_flexible_reserve",
    );
    expect(flexibleLine?.forecastDelta).toBe(-flexibleRemaining);
    expect(view.spendingPlanAudit?.sameCycleOverlapRemoved).toBeGreaterThan(0);
  });
});

describe("linked bank activity on a planned line", () => {
  it("clears an $820 deposit against an $800 Bookkeeping income line", () => {
    const planned = makeItem({
      id: "7b5d2663-bookkeeping",
      name: "Bookkeeping",
      category: "Bookkeeping",
      type: "income",
      budget_amount: 800,
      actual_amount: null,
      paid: false,
      transaction_date: "2026-12-05",
    });

    const display = overlayLinkedSpend(planned, 820);

    expect(planned.actual_amount).toBeNull();
    expect(planned.paid).toBe(false);
    expect(display.actual_amount).toBe(820);
    expect(display.paid).toBe(true);

    const view = buildBudgetForecastView(1000, [display]);
    const { summary } = buildLedger(1000, [display]);

    expect(view.clearedRows).toHaveLength(1);
    expect(view.clearedRows[0]?.actualDelta).toBe(820);
    expect(view.currentBankBalance).toBe(1820);
    expect(summary.currentActualBalance).toBe(1820);
    expect(view.forecastLines.filter((line) => line.kind === "scheduled_income")).toHaveLength(0);
    expect(view.forecastEndingBalance).toBe(1820);
  });

  it("clears $75 of a $340 expense and leaves $265 planned", () => {
    const planned = makeItem({
      id: "shopping-plan",
      name: "Shopping",
      category: "Shopping",
      type: "expense",
      budget_amount: 340,
      actual_amount: null,
      paid: false,
      transaction_date: "2026-12-05",
    });

    const display = overlayLinkedSpend(planned, 75);
    const view = buildBudgetForecastView(1000, [display]);
    const { summary } = buildLedger(1000, [display]);
    const stillPlanned = view.forecastLines.find((line) => line.forecastDelta === -265);

    expect(planned.paid).toBe(false);
    expect(display.actual_amount).toBe(75);
    expect(display.paid).toBe(true);
    expect(view.clearedRows[0]?.actualDelta).toBe(-75);
    expect(view.currentBankBalance).toBe(925);
    expect(summary.currentActualBalance).toBe(925);
    expect(stillPlanned?.forecastDelta).toBe(-265);
    expect(view.forecastLines.some((line) => line.forecastDelta === -340)).toBe(false);
    expect(view.forecastEndingBalance).toBe(660);
  });

  it("keeps the unpaid part of a planned bill after a partial bank charge", () => {
    const planned = makeItem({
      id: "insurance",
      name: "Car insurance",
      category: "Insurance",
      type: "bill",
      budget_amount: 340,
      actual_amount: null,
      paid: false,
    });
    const display = overlayLinkedSpend(planned, 75);
    const view = buildBudgetForecastView(1000, [display]);
    const stillPlanned = view.forecastLines.find((line) => line.label.includes("Remaining Planned"));

    expect(view.currentBankBalance).toBe(925);
    expect(stillPlanned?.forecastDelta).toBe(-265);
    expect(view.forecastEndingBalance).toBe(660);
  });

  it("keeps a hand-cleared $75 of a $340 expense planned, and uses $360 when spending runs over", () => {
    const partial = makeItem({
      id: "groceries-partial",
      name: "Groceries",
      category: "Groceries",
      type: "expense",
      budget_amount: 340,
      actual_amount: 75,
      paid: true,
      transaction_date: "2026-12-04",
    });
    const partialView = buildBudgetForecastView(1000, [partial]);
    const partialLeft = partialView.forecastLines.find((line) => line.forecastDelta === -265);

    expect(partialView.currentBankBalance).toBe(925);
    expect(partialLeft?.forecastDelta).toBe(-265);
    expect(partialLeft?.transactionDate).toBe("2026-12-04");
    expect(partialView.forecastLines.some((line) => line.forecastDelta === -340)).toBe(false);
    expect(partialView.forecastEndingBalance).toBe(660);

    const over = makeItem({
      id: "groceries-over",
      name: "Groceries",
      category: "Groceries",
      type: "expense",
      budget_amount: 340,
      actual_amount: 360,
      paid: true,
      transaction_date: "2026-12-04",
    });
    const overView = buildBudgetForecastView(1000, [over]);

    expect(overView.currentBankBalance).toBe(640);
    expect(overView.forecastLines.some((line) => line.forecastDelta === -340)).toBe(false);
    expect(overView.forecastLines.some((line) => line.forecastDelta === -265)).toBe(false);
    expect(overView.forecastEndingBalance).toBe(640);
  });

  it("raises the projection by the full $820 when Bookkeeping was planned at $800", () => {
    const received = makeItem({
      id: "bookkeeping",
      name: "Bookkeeping",
      category: "Bookkeeping",
      type: "income",
      budget_amount: 800,
      actual_amount: 820,
      paid: true,
      transaction_date: "2026-12-05",
    });
    const view = buildBudgetForecastView(1000, [received]);

    expect(view.currentBankBalance).toBe(1820);
    expect(view.forecastLines.filter((line) => line.kind === "scheduled_income")).toHaveLength(0);
    expect(view.forecastEndingBalance).toBe(1820);
  });
});

describe("spending plan remainder placement", () => {
  it("puts Groceries remaining at the end of the cycle without reserving the full plan again", () => {
    const plan: SpendingPlanView = {
      id: "plan-groceries",
      userId: TEST_USER_ID,
      name: "Jennifer Spending Plan",
      frequency: "every_2_weeks",
      status: "active",
      cycleStartDate: "2026-12-01",
      cycleEndDate: "2026-12-14",
      categories: [
        {
          id: "groc",
          category: "Groceries",
          budget: 340,
          spent: 75,
          includedInTodaysPace: false,
          categoryId: null,
        },
      ],
      recentSpending: [],
      paceStatus: "on_pace",
    };
    const items = [
      makeItem({
        id: "rent",
        name: "Rent",
        category: "Housing",
        type: "bill",
        budget_amount: 100,
        transaction_date: "2026-12-03",
      }),
      makeItem({
        id: "groceries",
        name: "Groceries",
        category: "Groceries",
        type: "expense",
        budget_amount: 340,
        actual_amount: 75,
        paid: true,
        transaction_date: "2026-12-02",
      }),
    ];

    const view = buildBudgetForecastView(1000, items, plan, "2026-12-05");
    const groceries = view.forecastLines.find(
      (line) => line.label.includes("Groceries") && line.forecastDelta < 0,
    );
    const rentIndex = view.forecastLines.findIndex((line) => line.budgetItemId === "rent");
    const groceriesIndex = view.forecastLines.findIndex((line) => line.id === groceries?.id);

    expect(groceries?.transactionDate).toBe("2026-12-14");
    expect(groceries?.forecastDelta).toBe(-265);
    expect(groceriesIndex).toBeGreaterThan(rentIndex);
    expect(view.forecastLines.filter((line) => line.forecastDelta === -340)).toHaveLength(0);
    expect(view.forecastLines.filter((line) => line.forecastDelta === -265)).toHaveLength(1);
    expect(view.currentBankBalance).toBe(925);
    expect(view.forecastEndingBalance).toBe(560);
    expect(view.forecastLines[groceriesIndex]?.forecastRunningBalance).toBe(
      (groceriesIndex === 0
        ? view.forecastAnchorBankBalance
        : view.forecastLines[groceriesIndex - 1]!.forecastRunningBalance) + -265,
    );
  });

  it("does not reserve a full groceries plan again after spending runs over", () => {
    const plan: SpendingPlanView = {
      id: "plan-groceries-over",
      userId: TEST_USER_ID,
      name: "Jennifer Spending Plan",
      frequency: "every_2_weeks",
      status: "active",
      cycleStartDate: "2026-12-01",
      cycleEndDate: "2026-12-14",
      categories: [
        {
          id: "groc",
          category: "Groceries",
          budget: 340,
          spent: 360,
          includedInTodaysPace: false,
          categoryId: null,
        },
      ],
      recentSpending: [],
      paceStatus: "on_pace",
    };
    const items = [
      makeItem({
        id: "groceries",
        name: "Groceries",
        category: "Groceries",
        type: "expense",
        budget_amount: 340,
        actual_amount: 360,
        paid: true,
        transaction_date: "2026-12-02",
      }),
    ];
    const view = buildBudgetForecastView(1000, items, plan, "2026-12-05");

    expect(view.currentBankBalance).toBe(640);
    expect(view.forecastLines.some((line) => line.forecastDelta === -340)).toBe(false);
    expect(view.forecastEndingBalance).toBe(640);
  });
});
