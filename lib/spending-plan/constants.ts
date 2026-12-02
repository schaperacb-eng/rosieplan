import type { SpendingPlanFrequency } from "@/lib/types/spending-plan-ui";

export const spendingPlanFrequencyLabels: Record<SpendingPlanFrequency, string> = {
  weekly: "Weekly",
  every_2_weeks: "Every 2 weeks",
  twice_monthly: "Twice monthly",
  monthly: "Monthly",
  custom: "Custom",
};

/** Fixed anchor for default biweekly cycle windows (every 14 days). */
export const BIWEEKLY_CYCLE_ANCHOR_ISO = "2026-01-01";
