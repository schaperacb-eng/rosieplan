/** Spending Plan UI and persistence types. */

export type SpendingPlanFrequency =
  | "weekly"
  | "every_2_weeks"
  | "twice_monthly"
  | "monthly"
  | "custom";

export type SpendingPlanStatus = "active" | "archived";

export type PaceStatus = "ahead" | "on_pace" | "slow_down";

export type SpendingPlanCategoryView = {
  id: string;
  category: string;
  budget: number;
  spent: number;
  includedInTodaysPace: boolean;
  categoryId: string | null;
};

export type RecentSpendingRow = {
  id: string;
  merchant: string;
  date: string;
  amount: number;
  category: string;
};

export type SpendingPlanView = {
  id: string;
  userId: string;
  name: string;
  frequency: SpendingPlanFrequency;
  cycleStartDate: string;
  cycleEndDate: string;
  status: SpendingPlanStatus;
  categories: SpendingPlanCategoryView[];
  recentSpending: RecentSpendingRow[];
  paceStatus: PaceStatus;
};

export type SpendingPlanCategoryFormValues = {
  id: string;
  category: string;
  budget: string;
  includedInTodaysPace: boolean;
};

export type SpendingPlanFormValues = {
  name: string;
  frequency: SpendingPlanFrequency;
  cycleStartDate: string;
  cycleEndDate: string;
  categories: SpendingPlanCategoryFormValues[];
  status: SpendingPlanStatus;
};

export type SpendingPlanRow = {
  id: string;
  user_id: string;
  name: string;
  cycle_frequency: SpendingPlanFrequency;
  current_cycle_start: string;
  current_cycle_end: string;
  active: boolean;
  created_at: string;
  updated_at: string;
};

export type SpendingPlanCategoryRow = {
  id: string;
  spending_plan_id: string;
  user_id: string;
  category_id: string | null;
  category_name: string;
  cycle_budget_amount: number;
  included_in_daily_pace: boolean;
  created_at: string;
  updated_at: string;
};

/** @deprecated Use SpendingPlanView */
export type MockSpendingPlan = SpendingPlanView & { owner?: string };

/** @deprecated Use SpendingPlanCategoryView */
export type MockSpendingPlanCategory = SpendingPlanCategoryView;

/** @deprecated Use RecentSpendingRow */
export type MockRecentSpending = RecentSpendingRow;
