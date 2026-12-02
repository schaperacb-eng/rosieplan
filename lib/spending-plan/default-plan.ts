import { BIWEEKLY_CYCLE_ANCHOR_ISO } from "@/lib/spending-plan/constants";
import type { SpendingPlanFrequency } from "@/lib/types/spending-plan-ui";

function parseIsoDate(iso: string): Date {
  return new Date(`${iso}T12:00:00`);
}

function formatIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Inclusive 14-day window containing `todayIso`, anchored to BIWEEKLY_CYCLE_ANCHOR_ISO. */
export function getBiweeklyCycleContaining(
  todayIso: string,
  anchorIso: string = BIWEEKLY_CYCLE_ANCHOR_ISO,
): { start: string; end: string } {
  const anchor = parseIsoDate(anchorIso);
  const today = parseIsoDate(todayIso);
  const msPerDay = 24 * 60 * 60 * 1000;
  const daysSinceAnchor = Math.floor((today.getTime() - anchor.getTime()) / msPerDay);
  const cycleIndex = Math.floor(daysSinceAnchor / 14);
  const start = new Date(anchor.getTime() + cycleIndex * 14 * msPerDay);
  const end = new Date(start.getTime() + 13 * msPerDay);

  return {
    start: formatIsoDate(start),
    end: formatIsoDate(end),
  };
}

export type DefaultJenniferCategorySeed = {
  category_name: string;
  cycle_budget_amount: number;
  included_in_daily_pace: boolean;
};

export const JENNIFER_DEFAULT_PLAN_NAME = "Jennifer Spending Plan";

export const JENNIFER_DEFAULT_CATEGORIES: DefaultJenniferCategorySeed[] = [
  { category_name: "Everything Else", cycle_budget_amount: 200, included_in_daily_pace: true },
  { category_name: "Dining Out", cycle_budget_amount: 60, included_in_daily_pace: true },
  { category_name: "Shopping", cycle_budget_amount: 65, included_in_daily_pace: true },
  { category_name: "Gas", cycle_budget_amount: 100, included_in_daily_pace: false },
];

export function buildDefaultJenniferPlanInsert(
  userId: string,
  todayIso: string,
): {
  plan: {
    user_id: string;
    name: string;
    cycle_frequency: SpendingPlanFrequency;
    current_cycle_start: string;
    current_cycle_end: string;
    active: boolean;
  };
  categories: Array<{
    user_id: string;
    category_name: string;
    cycle_budget_amount: number;
    included_in_daily_pace: boolean;
  }>;
} {
  const cycle = getBiweeklyCycleContaining(todayIso);

  return {
    plan: {
      user_id: userId,
      name: JENNIFER_DEFAULT_PLAN_NAME,
      cycle_frequency: "every_2_weeks",
      current_cycle_start: cycle.start,
      current_cycle_end: cycle.end,
      active: true,
    },
    categories: JENNIFER_DEFAULT_CATEGORIES.map((entry) => ({
      user_id: userId,
      category_name: entry.category_name,
      cycle_budget_amount: entry.cycle_budget_amount,
      included_in_daily_pace: entry.included_in_daily_pace,
    })),
  };
}
