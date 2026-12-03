import { formatCurrency } from "@/lib/budget/utils";
import { getTodayIsoDate } from "@/lib/spending-plan/budget-ledger";
import type {
  PaceStatus,
  SpendingPlanCategoryView,
  SpendingPlanView,
} from "@/lib/types/spending-plan-ui";

export function formatSpendingPlanCurrency(amount: number): string {
  return formatCurrency(amount);
}

function parseIsoDate(iso: string): Date {
  return new Date(`${iso}T12:00:00`);
}

/** Inclusive day count between two ISO dates (start and end both count). */
export function inclusiveDaysBetween(startIso: string, endIso: string): number {
  const start = parseIsoDate(startIso);
  const end = parseIsoDate(endIso);
  const msPerDay = 24 * 60 * 60 * 1000;
  const diff = Math.round((end.getTime() - start.getTime()) / msPerDay);
  return diff + 1;
}

/**
 * Days remaining in the cycle, including today.
 * Example: today Aug 6, cycle ends Aug 14 → 9 days (6–14 inclusive).
 */
export function getDaysRemainingIncludingToday(
  cycleEndIso: string,
  todayIso: string = getTodayIsoDate(),
): number {
  const today = parseIsoDate(todayIso);
  const end = parseIsoDate(cycleEndIso);

  if (today.getTime() > end.getTime()) {
    return 0;
  }

  return inclusiveDaysBetween(todayIso, cycleEndIso);
}

export function getCycleDayCount(plan: SpendingPlanView): number {
  return inclusiveDaysBetween(plan.cycleStartDate, plan.cycleEndDate);
}

export function getFlexibleCategories(plan: SpendingPlanView): SpendingPlanCategoryView[] {
  return plan.categories.filter((category) => category.includedInTodaysPace);
}

export function getTrackedCategories(plan: SpendingPlanView): SpendingPlanCategoryView[] {
  return plan.categories.filter((category) => !category.includedInTodaysPace);
}

export function isActiveSpendingPlanCycle(
  plan: SpendingPlanView,
  todayIso: string = getTodayIsoDate(),
): boolean {
  if (plan.status !== "active") {
    return false;
  }

  return todayIso >= plan.cycleStartDate && todayIso <= plan.cycleEndDate;
}

export function getSpendingPlanDisplayName(plan: SpendingPlanView): string {
  const trimmed = plan.name.trim();
  const spendingPlanSuffix = trimmed.match(/^(.+?)\s+spending\s+plan$/i);
  if (spendingPlanSuffix?.[1]) {
    return spendingPlanSuffix[1].trim();
  }

  return trimmed.split(/\s+/)[0] ?? trimmed;
}

export type FlexibleSpendingMetrics = {
  flexibleBudget: number;
  flexibleSpent: number;
  flexibleRemaining: number;
};

/** Pool metrics for flexible (daily-pace) categories — shared by Spending Plan UI and forecast. */
export function computeFlexibleSpendingMetrics(
  plan: SpendingPlanView,
): FlexibleSpendingMetrics {
  const flexible = getFlexibleCategories(plan);
  const flexibleBudget = sumCategoryBudget(flexible);
  const flexibleSpent = sumCategorySpent(flexible);
  const flexibleRemaining = Math.max(0, flexibleBudget - flexibleSpent);

  return {
    flexibleBudget,
    flexibleSpent,
    flexibleRemaining,
  };
}

export type TrackedCategoryMetrics = {
  trackedBudget: number;
  trackedSpent: number;
  trackedRemaining: number;
};

export function computeTrackedCategoryMetrics(
  plan: SpendingPlanView,
  categoryName: string,
): TrackedCategoryMetrics | null {
  const normalized = categoryName.trim().replace(/\s+/g, " ");
  const category = getTrackedCategories(plan).find(
    (row) => row.category.trim().replace(/\s+/g, " ") === normalized,
  );
  if (!category) {
    return null;
  }

  const trackedBudget = category.budget;
  const trackedSpent = category.spent;
  const trackedRemaining = Math.max(0, trackedBudget - trackedSpent);

  return {
    trackedBudget,
    trackedSpent,
    trackedRemaining,
  };
}

/** Same as “Flexible Remaining” on the Spending Plan page — use for forecast rows. */
export function getSpendingPlanFlexibleSpendingLeft(plan: SpendingPlanView): number {
  return Math.max(0, computeFlexibleSpendingMetrics(plan).flexibleRemaining);
}

/** Same value as “Flexible Remaining” on the Spending Plan page (never negative). */
export function getSpendingPlanFlexibleRemainingForForecast(
  plan: SpendingPlanView,
): number {
  return getSpendingPlanFlexibleSpendingLeft(plan);
}

export function getTrackedCategoryForecastDeduction(
  plan: SpendingPlanView,
  categoryName: string,
): number {
  return computeTrackedCategoryMetrics(plan, categoryName)?.trackedRemaining ?? 0;
}

/** @deprecated Use getSpendingPlanFlexibleRemainingForForecast */
export function getFlexiblePoolForecastDeduction(plan: SpendingPlanView): number {
  return getSpendingPlanFlexibleRemainingForForecast(plan);
}

export function isFlexibleSpendingPlanCategory(
  plan: SpendingPlanView,
  categoryName: string,
): boolean {
  const normalized = categoryName.trim().replace(/\s+/g, " ");
  return getFlexibleCategories(plan).some(
    (row) => row.category.trim().replace(/\s+/g, " ") === normalized,
  );
}

export function isTrackedSpendingPlanCategory(
  plan: SpendingPlanView,
  categoryName: string,
): boolean {
  const normalized = categoryName.trim().replace(/\s+/g, " ");
  return getTrackedCategories(plan).some(
    (row) => row.category.trim().replace(/\s+/g, " ") === normalized,
  );
}

export function sumCategoryBudget(categories: SpendingPlanCategoryView[]): number {
  return categories.reduce((total, category) => total + category.budget, 0);
}

export function sumCategorySpent(categories: SpendingPlanCategoryView[]): number {
  return categories.reduce((total, category) => total + category.spent, 0);
}

export function getCategoryRemaining(category: SpendingPlanCategoryView): number {
  return category.budget - category.spent;
}

export function getCategoryDisplayRemaining(category: SpendingPlanCategoryView): {
  remainingDisplay: number;
  overBy: number | null;
} {
  const raw = getCategoryRemaining(category);
  if (raw < 0) {
    return { remainingDisplay: 0, overBy: Math.abs(raw) };
  }

  return { remainingDisplay: raw, overBy: null };
}

export type SpendingPlanMetrics = {
  daysRemaining: number;
  flexibleBudget: number;
  flexibleSpent: number;
  flexibleRemaining: number;
  trackedBudget: number;
  trackedSpent: number;
  trackedRemaining: number;
  originalDailyPace: number;
  currentDailyPace: number;
  flexibleOverBudgetAmount: number;
  isFlexibleOverBudget: boolean;
  paceStatus: PaceStatus;
};

export function computeSpendingPlanMetrics(
  plan: SpendingPlanView,
  todayIso: string = getTodayIsoDate(),
): SpendingPlanMetrics {
  const tracked = getTrackedCategories(plan);

  const {
    flexibleBudget,
    flexibleSpent,
    flexibleRemaining,
  } = computeFlexibleSpendingMetrics(plan);
  const flexibleRemainingRaw = flexibleBudget - flexibleSpent;
  const trackedBudget = sumCategoryBudget(tracked);
  const trackedSpent = sumCategorySpent(tracked);
  const trackedRemaining = trackedBudget - trackedSpent;

  const daysRemaining = getDaysRemainingIncludingToday(plan.cycleEndDate, todayIso);
  const totalCycleDays = getCycleDayCount(plan);
  const originalDailyPace = totalCycleDays > 0 ? flexibleBudget / totalCycleDays : 0;

  const isFlexibleOverBudget = flexibleRemainingRaw < 0;
  const flexibleOverBudgetAmount = isFlexibleOverBudget ? Math.abs(flexibleRemainingRaw) : 0;

  let currentDailyPace = 0;
  if (!isFlexibleOverBudget && daysRemaining > 0) {
    currentDailyPace = flexibleRemainingRaw / daysRemaining;
  }

  let paceStatus: PaceStatus = plan.paceStatus;
  if (!isFlexibleOverBudget && daysRemaining > 0 && originalDailyPace > 0) {
    const ratio = currentDailyPace / originalDailyPace;
    if (ratio > 1.05) {
      paceStatus = "ahead";
    } else if (ratio < 0.95) {
      paceStatus = "slow_down";
    } else {
      paceStatus = "on_pace";
    }
  } else if (isFlexibleOverBudget) {
    paceStatus = "slow_down";
  }

  return {
    daysRemaining,
    flexibleBudget,
    flexibleSpent,
    flexibleRemaining,
    trackedBudget,
    trackedSpent,
    trackedRemaining,
    originalDailyPace,
    currentDailyPace,
    flexibleOverBudgetAmount,
    isFlexibleOverBudget,
    paceStatus,
  };
}

export function getPaceStatusLabel(status: PaceStatus): string {
  switch (status) {
    case "ahead":
      return "Ahead of Pace";
    case "on_pace":
      return "On Pace";
    case "slow_down":
      return "Slow Down";
    default:
      return status;
  }
}

export function formatCycleDateRange(startIso: string, endIso: string): string {
  const start = parseIsoDate(startIso);
  const end = parseIsoDate(endIso);
  const startLabel = start.toLocaleDateString("en-US", { month: "long", day: "numeric" });
  const endLabel = end.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
  });
  return `${startLabel}–${endLabel}`;
}

export function formatShortDate(iso: string): string {
  return parseIsoDate(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function roundPace(value: number): number {
  return Math.round(value * 100) / 100;
}
