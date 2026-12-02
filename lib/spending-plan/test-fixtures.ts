import {
  buildSpendingPlanView,
  type SpendingPlanBudgetItemSlice,
} from "@/lib/spending-plan/budget-ledger";
import { JENNIFER_DEFAULT_CATEGORIES } from "@/lib/spending-plan/default-plan";
import type {
  SpendingPlanCategoryRow,
  SpendingPlanRow,
} from "@/lib/types/spending-plan-ui";

export const TEST_USER_ID = "11111111-1111-1111-1111-111111111111";
export const OTHER_USER_ID = "22222222-2222-2222-2222-222222222222";

export const TEST_CYCLE = {
  start: "2026-08-01",
  end: "2026-08-14",
};

export const TEST_TODAY = "2026-08-06";

export function buildJenniferPlanRow(
  overrides: Partial<SpendingPlanRow> = {},
): SpendingPlanRow {
  return {
    id: "plan-jennifer",
    user_id: TEST_USER_ID,
    name: "Jennifer Spending Plan",
    cycle_frequency: "every_2_weeks",
    current_cycle_start: TEST_CYCLE.start,
    current_cycle_end: TEST_CYCLE.end,
    active: true,
    created_at: "2026-08-01T00:00:00Z",
    updated_at: "2026-08-01T00:00:00Z",
    ...overrides,
  };
}

export function buildJenniferCategoryRows(): SpendingPlanCategoryRow[] {
  return JENNIFER_DEFAULT_CATEGORIES.map((entry, index) => ({
    id: `cat-${index}`,
    spending_plan_id: "plan-jennifer",
    user_id: TEST_USER_ID,
    category_id: null,
    category_name: entry.category_name,
    cycle_budget_amount: entry.cycle_budget_amount,
    included_in_daily_pace: entry.included_in_daily_pace,
    created_at: "2026-08-01T00:00:00Z",
    updated_at: "2026-08-01T00:00:00Z",
  }));
}

export function expenseItem(
  overrides: Partial<SpendingPlanBudgetItemSlice> & Pick<SpendingPlanBudgetItemSlice, "id">,
): SpendingPlanBudgetItemSlice {
  return {
    user_id: TEST_USER_ID,
    name: "Purchase",
    category: "Everything Else",
    type: "expense",
    actual_amount: 10,
    transaction_date: "2026-08-05",
    ...overrides,
  };
}

export function buildJenniferView(items: SpendingPlanBudgetItemSlice[] = []) {
  return buildSpendingPlanView(
    buildJenniferPlanRow(),
    buildJenniferCategoryRows(),
    items,
    TEST_USER_ID,
  );
}

export function buildKidsPlanRow(
  overrides: Partial<SpendingPlanRow> = {},
): SpendingPlanRow {
  return {
    id: "plan-kids",
    user_id: TEST_USER_ID,
    name: "Kids Spending Plan",
    cycle_frequency: "every_2_weeks",
    current_cycle_start: TEST_CYCLE.start,
    current_cycle_end: TEST_CYCLE.end,
    active: true,
    created_at: "2026-08-01T00:00:00Z",
    updated_at: "2026-08-01T00:00:00Z",
    ...overrides,
  };
}

export function buildKidsCategoryRows(): SpendingPlanCategoryRow[] {
  return [
    {
      id: "kids-flex",
      spending_plan_id: "plan-kids",
      user_id: TEST_USER_ID,
      category_id: null,
      category_name: "Kids Fun",
      cycle_budget_amount: 200,
      included_in_daily_pace: true,
      created_at: "2026-08-01T00:00:00Z",
      updated_at: "2026-08-01T00:00:00Z",
    },
  ];
}

export function buildKidsView(items: SpendingPlanBudgetItemSlice[] = []) {
  return buildSpendingPlanView(
    buildKidsPlanRow(),
    buildKidsCategoryRows(),
    items,
    TEST_USER_ID,
  );
}

/** Live-style fixture: flexible budget 378.22, spent 227.08, remaining 151.14 */
export const KID_BIRTHDAYS_PLAN_ID = "plan-kid-birthdays";

export function buildKidBirthdaysPlanRow(
  overrides: Partial<SpendingPlanRow> = {},
): SpendingPlanRow {
  return {
    id: KID_BIRTHDAYS_PLAN_ID,
    user_id: TEST_USER_ID,
    name: "Kid Birthdays Spending Plan",
    cycle_frequency: "every_2_weeks",
    current_cycle_start: TEST_CYCLE.start,
    current_cycle_end: TEST_CYCLE.end,
    active: true,
    created_at: "2026-08-01T00:00:00Z",
    updated_at: "2026-08-01T00:00:00Z",
    ...overrides,
  };
}

export function buildKidBirthdaysCategoryRows(): SpendingPlanCategoryRow[] {
  return [
    {
      id: "kb-flex-1",
      spending_plan_id: KID_BIRTHDAYS_PLAN_ID,
      user_id: TEST_USER_ID,
      category_id: null,
      category_name: "Birthday Gifts",
      cycle_budget_amount: 250,
      included_in_daily_pace: true,
      created_at: "2026-08-01T00:00:00Z",
      updated_at: "2026-08-01T00:00:00Z",
    },
    {
      id: "kb-flex-2",
      spending_plan_id: KID_BIRTHDAYS_PLAN_ID,
      user_id: TEST_USER_ID,
      category_id: null,
      category_name: "Party Supplies",
      cycle_budget_amount: 128.22,
      included_in_daily_pace: true,
      created_at: "2026-08-01T00:00:00Z",
      updated_at: "2026-08-01T00:00:00Z",
    },
    {
      id: "kb-tracked",
      spending_plan_id: KID_BIRTHDAYS_PLAN_ID,
      user_id: TEST_USER_ID,
      category_id: null,
      category_name: "Birthday Cards",
      cycle_budget_amount: 40,
      included_in_daily_pace: false,
      created_at: "2026-08-01T00:00:00Z",
      updated_at: "2026-08-01T00:00:00Z",
    },
  ];
}

export function buildKidBirthdaysView(
  items: SpendingPlanBudgetItemSlice[] = [
    expenseItem({
      id: "kb-spend-1",
      category: "Birthday Gifts",
      actual_amount: 150,
      transaction_date: "2026-08-03",
    }),
    expenseItem({
      id: "kb-spend-2",
      category: "Party Supplies",
      actual_amount: 77.08,
      transaction_date: "2026-08-05",
    }),
  ],
) {
  return buildSpendingPlanView(
    buildKidBirthdaysPlanRow(),
    buildKidBirthdaysCategoryRows(),
    items,
    TEST_USER_ID,
  );
}
