import {
  budgetItemsToSpendingPlanSlices,
  cloneSpendingPlanView,
  refreshSpendingPlanViewSpent,
} from "@/lib/spending-plan/budget-ledger";
import { buildLedger, isExpenseType } from "@/lib/budget/utils";
import { buildBudgetForecastView } from "@/lib/budget/forecast-register";
import { getSpendingPlanFlexibleRemainingForForecast } from "@/lib/spending-plan/utils";
import type { SpendingPlanView } from "@/lib/types/spending-plan-ui";
import type { BudgetItem, LedgerRow, LedgerSummary } from "@/lib/types/budget";

export type SpendingPlanCycleRange = {
  startIso: string;
  endIso: string;
};

export type SpendingPlanReservationLine = {
  label: string;
  /** Positive dollars reserved against Budgeted Running Balance. */
  amount: number;
  /** Extra projected deduction beyond what buildLedger already applied. */
  additionalProjectedDeduction: number;
};

export type SpendingPlanReservationAudit = {
  cycle: SpendingPlanCycleRange;
  currentSpendingPlanRemaining: SpendingPlanReservationLine;
  nextCycleAllowance: SpendingPlanReservationLine;
  sameCycleOverlapRemoved: number;
  totalAdditionalProjectedDeduction: number;
  ledgerProjectedEndingBeforeAdjustments: number;
  adjustedProjectedEndingBalance: number;
};

export type LedgerWithSpendingPlanReservations = {
  rows: LedgerRow[];
  summary: LedgerSummary;
  spendingPlanReservations: SpendingPlanReservationAudit | null;
};

export function isIsoDateInInclusiveCycle(
  dateIso: string,
  cycle: SpendingPlanCycleRange,
): boolean {
  return dateIso >= cycle.startIso && dateIso <= cycle.endIso;
}

export function isIsoDateAfterCycleEnd(
  dateIso: string,
  cycleEndIso: string,
): boolean {
  return dateIso > cycleEndIso;
}

export function getSpendingPlanCycleRemaining(plan: SpendingPlanView): number {
  return getSpendingPlanFlexibleRemainingForForecast(plan);
}

export function isAllowanceBudgetItem(item: BudgetItem): boolean {
  const label = `${item.name} ${item.category}`.toLowerCase();
  return label.includes("allowance");
}

function getBudgetItemDateIso(item: BudgetItem): string | null {
  if (!item.transaction_date) {
    return null;
  }

  return item.transaction_date;
}

/**
 * Double-count only when a same-cycle allowance budget row covers the same
 * Spending Plan remainder window — not ordinary monthly category budget lines.
 */
export function computeSpendingPlanSameCycleLedgerOverlap(
  plan: SpendingPlanView,
  items: BudgetItem[],
): number {
  const cycle: SpendingPlanCycleRange = {
    startIso: plan.cycleStartDate,
    endIso: plan.cycleEndDate,
  };

  const planRemainingTotal = getSpendingPlanCycleRemaining(plan);
  if (planRemainingTotal <= 0) {
    return 0;
  }

  const sameCycleAllowanceBudget = items.reduce((sum, item) => {
    if (!isExpenseType(item.type) || !isAllowanceBudgetItem(item)) {
      return sum;
    }

    const dateIso = getBudgetItemDateIso(item);
    if (!dateIso || !isIsoDateInInclusiveCycle(dateIso, cycle)) {
      return sum;
    }

    return sum + Number(item.budget_amount);
  }, 0);

  if (sameCycleAllowanceBudget <= 0) {
    return 0;
  }

  return Math.min(planRemainingTotal, sameCycleAllowanceBudget);
}

export function findNextCycleAllowanceBudgetItems(
  items: BudgetItem[],
  cycle: SpendingPlanCycleRange,
): BudgetItem[] {
  return items.filter((item) => {
    if (!isExpenseType(item.type) || !isAllowanceBudgetItem(item)) {
      return false;
    }

    const dateIso = getBudgetItemDateIso(item);
    if (!dateIso) {
      return false;
    }

    if (Number(item.budget_amount) <= 0) {
      return false;
    }

    return isIsoDateAfterCycleEnd(dateIso, cycle.endIso);
  });
}


export function computeSpendingPlanReservationAudit(
  beginningBalance: number,
  items: BudgetItem[],
  plan: SpendingPlanView | null,
  todayIso?: string,
): SpendingPlanReservationAudit | null {
  const planForForecast = resolvePlanForForecast(plan);
  return buildBudgetForecastView(beginningBalance, items, planForForecast, todayIso)
    .spendingPlanAudit;
}

/**
 * Forecast uses Spending Plan views as loaded for the Spending Plan page (full-user
 * ledger for cycle spend). Do not recompute `spent` from the open month's budget
 * rows alone — that understates spend and makes flexibleRemaining equal flexibleBudget.
 */
function resolvePlansForForecast(plans: SpendingPlanView[]): SpendingPlanView[] {
  if (plans.length === 0) {
    return [];
  }

  return plans.map((plan) => cloneSpendingPlanView(plan));
}

/** Recompute cycle spent from budget ledger rows (tests or server with full item scope). */
export function refreshPlansForForecastFromBudgetItems(
  plans: SpendingPlanView[],
  items: BudgetItem[],
): SpendingPlanView[] {
  if (plans.length === 0 || items.length === 0) {
    return resolvePlansForForecast(plans);
  }

  const slices = budgetItemsToSpendingPlanSlices(items);

  return plans.map((plan) => {
    const userId = plan.userId || items.find((item) => item.user_id)?.user_id;
    if (!userId) {
      return cloneSpendingPlanView(plan);
    }

    return refreshSpendingPlanViewSpent(cloneSpendingPlanView(plan), slices, userId);
  });
}

function resolvePlanForForecast(plan: SpendingPlanView | null): SpendingPlanView | null {
  const [resolved] = resolvePlansForForecast(plan ? [plan] : []);
  return resolved ?? plan;
}

export function applySpendingPlanReservations(
  beginningBalance: number,
  items: BudgetItem[],
  plan: SpendingPlanView | null,
  todayIso?: string,
  allPlans: SpendingPlanView[] | null = null,
): LedgerWithSpendingPlanReservations & {
  forecastView: ReturnType<typeof buildBudgetForecastView>;
} {
  const { rows, summary } = buildLedger(beginningBalance, items);
  const planCandidates = allPlans ?? (plan ? [plan] : []);
  const plansForForecast = resolvePlansForForecast(planCandidates);
  const forecastView = buildBudgetForecastView(
    beginningBalance,
    items,
    plansForForecast,
    todayIso,
  );
  const spendingPlanReservations = forecastView.spendingPlanAudit;

  return {
    rows,
    summary: {
      ...summary,
      projectedEndingBalance: forecastView.forecastEndingBalance,
    },
    spendingPlanReservations,
    forecastView,
  };
}
