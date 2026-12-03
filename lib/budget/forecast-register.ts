/**
 * Forecast register (check-register style) — calculated at read time; no extra budget_items rows.
 *
 * Row classification uses existing budget_items fields only (see classifyBudgetItem).
 */
import {
  formatCurrency,
  getActualDelta,
  getCheckingLedgerDelta,
  getEffectiveActualAmount,
  isSavingsTransfer,
  normalizeCategoryIdentity,
  normalizeTransactionDate,
  sortItemsByTransactionDate,
} from "@/lib/budget/utils";
import type { BudgetItem } from "@/lib/types/budget";
import type { SpendingPlanView } from "@/lib/types/spending-plan-ui";
import {
  computeSpendingPlanSameCycleLedgerOverlap,
  findNextCycleAllowanceBudgetItems,
  isAllowanceBudgetItem,
  isIsoDateAfterCycleEnd,
  type SpendingPlanCycleRange,
  type SpendingPlanReservationAudit,
} from "@/lib/budget/spending-plan-ledger-reservations";
import {
  getPrimaryActivePlanForPace,
  getTodayIsoDate,
} from "@/lib/spending-plan/budget-ledger";
import {
  formatCycleDateRange,
  getSpendingPlanDisplayName,
  computeFlexibleSpendingMetrics,
  getSpendingPlanFlexibleSpendingLeft,
  getTrackedCategoryForecastDeduction,
  isActiveSpendingPlanCycle,
  isFlexibleSpendingPlanCategory,
  isTrackedSpendingPlanCategory,
  sumCategoryBudget,
  sumCategorySpent,
  getTrackedCategories,
} from "@/lib/spending-plan/utils";

export type BudgetItemRole =
  | "category_planning"
  | "cleared_transaction"
  | "pending_transaction"
  | "scheduled_bill"
  | "scheduled_expense"
  | "scheduled_income"
  | "savings_transfer"
  | "other";

export type ForecastLineKind =
  | "scheduled_income"
  | "scheduled_expense"
  | "category_income_remaining"
  | "category_expense_reserve"
  | "spending_plan_current"
  | "spending_plan_allowance"
  | "spending_plan_flexible_reserve";

export type ClearedRegisterRow = {
  item: BudgetItem;
  currentBankBalance: number;
  actualDelta: number;
};

export type ForecastRowInteractionType =
  | "real_item"
  | "category_reserve"
  | "spending_plan_reserve"
  | "summary";

export type ForecastRegisterLine = {
  id: string;
  kind: ForecastLineKind;
  label: string;
  category: string;
  transactionDate: string | null;
  /** Signed effect on forecast (income +, expense −). */
  forecastDelta: number;
  forecastRunningBalance: number;
  isCalculatedReserve: boolean;
  sourceItem: BudgetItem | null;
  overBy: number | null;
  role: BudgetItemRole | "calculated";
  interactionType: ForecastRowInteractionType;
  /** Persisted budget_items id when interactionType is real_item. */
  budgetItemId: string | null;
  /** Snapshot for category_reserve rows (read-only breakdown). */
  categoryReserve: CategoryReserveAuditRow | null;
  /** Active Spending Plan cycle shown under calculated reserve labels. */
  cycleDateRangeLabel: string | null;
  spendingPlanId: string | null;
  cycleStartDate: string | null;
  cycleEndDate: string | null;
};

export type ForecastRegisterResult = {
  clearedRows: ClearedRegisterRow[];
  forecastLines: ForecastRegisterLine[];
  forecastAnchorBankBalance: number;
  forecastEndingBalance: number;
  spendingPlanAudit: SpendingPlanReservationAudit | null;
  categoryReserveAudit: CategoryReserveAuditRow[];
};

export type CategoryReserveAuditRow = {
  category: string;
  categoryBudget: number;
  clearedSpending: number;
  pendingSpending: number;
  remainingReserve: number;
  overBy: number;
  usesReserveModel: boolean;
};

const SYNTHETIC_ID_PREFIX = "forecast:";

/** Development-only: forecast flexible row must match Spending Plan “Flexible Remaining”. */
function devAssertFlexibleForecastMatchesSpendingPlanPage(
  plan: SpendingPlanView,
  forecastDelta: number,
): void {
  if (process.env.NODE_ENV !== "development") {
    return;
  }

  const metrics = computeFlexibleSpendingMetrics(plan);
  const tracked = getTrackedCategories(plan);
  const trackedBudget = sumCategoryBudget(tracked);
  const trackedSpent = sumCategorySpent(tracked);
  const totalPlanBudget = sumCategoryBudget(plan.categories);
  const totalPlanSpent = sumCategorySpent(plan.categories);

  if (/kid birthdays/i.test(plan.name)) {
    console.info("[forecast] Kid Birthdays spending plan metrics", {
      spending_plan_id: plan.id,
      cycleStartDate: plan.cycleStartDate,
      cycleEndDate: plan.cycleEndDate,
      flexibleBudget: metrics.flexibleBudget,
      flexibleSpent: metrics.flexibleSpent,
      flexibleRemaining: metrics.flexibleRemaining,
      trackedBudget,
      trackedSpent,
      trackedRemaining: Math.max(0, trackedBudget - trackedSpent),
      totalPlanBudget,
      totalPlanSpent,
      forecastDelta,
    });
  }

  const expectedDelta = -getSpendingPlanFlexibleSpendingLeft(plan);
  if (Math.abs(forecastDelta - expectedDelta) > 0.009) {
    throw new Error(
      `Forecast flexible delta ${forecastDelta} must equal -flexibleRemaining (${expectedDelta}) for plan ${plan.id} (${plan.name}).`,
    );
  }

  if (Math.abs(metrics.flexibleRemaining - 151.14) < 0.015) {
    if (Math.abs(Math.abs(forecastDelta) - 151.14) > 0.009) {
      throw new Error(
        "Kid Birthdays flexibleRemaining 151.14 requires forecast |forecastDelta| 151.14.",
      );
    }
  }
}

export type SpendingPlansForForecast = SpendingPlanView | SpendingPlanView[] | null;

export function normalizeSpendingPlansForForecast(
  plans: SpendingPlansForForecast,
): SpendingPlanView[] {
  if (!plans) {
    return [];
  }

  return Array.isArray(plans) ? plans : [plans];
}

function getActiveSpendingPlansInCycle(
  plans: SpendingPlanView[],
  todayIso: string,
): SpendingPlanView[] {
  return plans.filter((plan) => isActiveSpendingPlanCycle(plan, todayIso));
}

function realForecastLineFields(item: BudgetItem): {
  interactionType: "real_item";
  budgetItemId: string;
  sourceItem: BudgetItem;
  categoryReserve: null;
  cycleDateRangeLabel: null;
  spendingPlanId: null;
  cycleStartDate: null;
  cycleEndDate: null;
} {
  return {
    interactionType: "real_item",
    budgetItemId: item.id,
    sourceItem: item,
    categoryReserve: null,
    cycleDateRangeLabel: null,
    spendingPlanId: null,
    cycleStartDate: null,
    cycleEndDate: null,
  };
}

function categoryReserveLineFields(audit: CategoryReserveAuditRow): {
  interactionType: "category_reserve";
  budgetItemId: null;
  sourceItem: null;
  categoryReserve: CategoryReserveAuditRow;
  cycleDateRangeLabel: null;
  spendingPlanId: null;
  cycleStartDate: null;
  cycleEndDate: null;
} {
  return {
    interactionType: "category_reserve",
    budgetItemId: null,
    sourceItem: null,
    categoryReserve: audit,
    cycleDateRangeLabel: null,
    spendingPlanId: null,
    cycleStartDate: null,
    cycleEndDate: null,
  };
}

function spendingPlanReserveLineFields(
  plan: SpendingPlanView | null,
  cycleDateRangeLabel: string | null = null,
): {
  interactionType: "spending_plan_reserve";
  budgetItemId: null;
  sourceItem: null;
  categoryReserve: null;
  cycleDateRangeLabel: string | null;
  spendingPlanId: string | null;
  cycleStartDate: string | null;
  cycleEndDate: string | null;
} {
  return {
    interactionType: "spending_plan_reserve",
    budgetItemId: null,
    sourceItem: null,
    categoryReserve: null,
    cycleDateRangeLabel,
    spendingPlanId: plan?.id ?? null,
    cycleStartDate: plan?.cycleStartDate ?? null,
    cycleEndDate: plan?.cycleEndDate ?? null,
  };
}

export function findCategoryReserveAudit(
  audits: CategoryReserveAuditRow[],
  category: string,
): CategoryReserveAuditRow | null {
  const normalized = normalizeCategoryIdentity(category);
  return (
    audits.find((row) => normalizeCategoryIdentity(row.category) === normalized) ?? null
  );
}

/**
 * Monthly category envelope rows (Shopping, Gas, …) use the category label as the line
 * description so reserves can cover sibling $0-budget transactions in that category.
 */
export function isExpenseCategoryEnvelopeRow(item: BudgetItem): boolean {
  if (item.type !== "expense") {
    return false;
  }

  if (isAllowanceBudgetItem(item)) {
    return false;
  }

  if (isExpenseTransactionRow(item)) {
    return false;
  }

  if (Number(item.budget_amount) <= 0) {
    return false;
  }

  if (
    normalizeCategoryIdentity(item.name) === normalizeCategoryIdentity(item.category)
  ) {
    return true;
  }

  const actual =
    item.actual_amount !== null && item.actual_amount !== undefined
      ? Number(item.actual_amount)
      : 0;

  // One ledger row holds both the category cap and spend (e.g. "Gas fill-up").
  return actual > 0;
}

export function classifyBudgetItem(item: BudgetItem): BudgetItemRole {
  if (isSavingsTransfer(item)) {
    return "savings_transfer";
  }

  if (item.paid) {
    const actual =
      item.actual_amount !== null && item.actual_amount !== undefined
        ? Number(item.actual_amount)
        : 0;
    if (actual !== 0 || Number(item.budget_amount) > 0) {
      return "cleared_transaction";
    }
    return "other";
  }

  if (item.type === "income" && Number(item.budget_amount) > 0) {
    return "scheduled_income";
  }

  if (item.type === "bill" && Number(item.budget_amount) > 0) {
    return "scheduled_bill";
  }

  if (isAllowanceBudgetItem(item) && Number(item.budget_amount) > 0) {
    return "scheduled_bill";
  }

  if (item.type === "expense") {
    const actual =
      item.actual_amount !== null && item.actual_amount !== undefined
        ? Number(item.actual_amount)
        : 0;
    if (Number(item.budget_amount) === 0 && actual > 0) {
      return "pending_transaction";
    }
    if (Number(item.budget_amount) > 0) {
      if (isExpenseCategoryEnvelopeRow(item)) {
        return "category_planning";
      }
      return "scheduled_expense";
    }
  }

  return "other";
}

export function isExpenseTransactionRow(item: BudgetItem): boolean {
  if (item.type !== "expense") {
    return false;
  }

  const actual =
    item.actual_amount !== null && item.actual_amount !== undefined
      ? Number(item.actual_amount)
      : 0;

  return actual > 0 && Number(item.budget_amount) === 0;
}

export function isExpenseCategoryPlanningRow(item: BudgetItem): boolean {
  return isExpenseCategoryEnvelopeRow(item);
}

function effectiveExpenseActual(item: BudgetItem): number {
  if (item.actual_amount !== null && item.actual_amount !== undefined) {
    return Number(item.actual_amount);
  }
  return 0;
}

export function computeExpenseCategoryReserve(
  category: string,
  items: BudgetItem[],
): CategoryReserveAuditRow {
  const normalized = normalizeCategoryIdentity(category);
  const inCategory = items.filter(
    (item) =>
      item.type === "expense" &&
      normalizeCategoryIdentity(item.category) === normalized,
  );

  const categoryBudget = inCategory.reduce(
    (sum, item) => sum + (isExpenseCategoryPlanningRow(item) ? Number(item.budget_amount) : 0),
    0,
  );

  const clearedSpending = inCategory.reduce((sum, item) => {
    if (!item.paid) {
      return sum;
    }
    return sum + Math.max(0, effectiveExpenseActual(item));
  }, 0);

  const pendingSpending = inCategory.reduce((sum, item) => {
    if (item.paid) {
      return sum;
    }
    if (!isExpenseTransactionRow(item)) {
      return sum;
    }
    return sum + Math.max(0, effectiveExpenseActual(item));
  }, 0);

  const spent = clearedSpending + pendingSpending;
  const remainingReserve = Math.max(0, categoryBudget - spent);
  const overBy = Math.max(0, spent - categoryBudget);

  return {
    category,
    categoryBudget,
    clearedSpending,
    pendingSpending,
    remainingReserve,
    overBy,
    usesReserveModel: true,
  };
}

/**
 * Remaining expected income for one budget_items row (v1: same-row budget vs cleared actual only).
 * Schema does not link a deposit on row B to a plan on row A in the same category.
 */
export function computeIncomeRowRemainingExpected(item: BudgetItem): number {
  if (item.type !== "income") {
    return 0;
  }

  const budget = Number(item.budget_amount);
  if (budget <= 0) {
    return 0;
  }

  const clearedActual = item.paid ? getEffectiveActualAmount(item) : 0;
  return Math.max(0, budget - clearedActual);
}

export function computeIncomeCategoryRemaining(
  category: string,
  items: BudgetItem[],
): { category: string; budgeted: number; cleared: number; remaining: number } {
  const normalized = normalizeCategoryIdentity(category);
  const inCategory = items.filter(
    (item) =>
      item.type === "income" &&
      normalizeCategoryIdentity(item.category) === normalized,
  );

  const budgeted = inCategory.reduce((sum, item) => sum + Number(item.budget_amount), 0);
  const cleared = inCategory.reduce((sum, item) => {
    if (!item.paid) {
      return sum;
    }
    return sum + getEffectiveActualAmount(item);
  }, 0);

  const remaining = inCategory.reduce(
    (sum, item) => sum + computeIncomeRowRemainingExpected(item),
    0,
  );

  return {
    category,
    budgeted,
    cleared,
    remaining,
  };
}

/** Uncleared real rows: prefer actual when set, else budget (supports budget $0 / actual $350). */
export function getRealPendingForecastAmount(item: BudgetItem): number {
  const actual =
    item.actual_amount !== null && item.actual_amount !== undefined
      ? Number(item.actual_amount)
      : 0;
  if (actual > 0) {
    return actual;
  }
  return Number(item.budget_amount);
}

export function getRealPendingForecastDelta(item: BudgetItem): number {
  const amount = getRealPendingForecastAmount(item);
  if (amount <= 0) {
    return 0;
  }
  return getCheckingLedgerDelta(item, amount);
}

function compareForecastLines(left: ForecastRegisterLine, right: ForecastRegisterLine): number {
  const leftDate = left.transactionDate ?? "9999-12-31";
  const rightDate = right.transactionDate ?? "9999-12-31";
  if (leftDate !== rightDate) {
    return leftDate.localeCompare(rightDate);
  }
  return left.label.localeCompare(right.label);
}

export function buildClearedRegister(
  beginningBalance: number,
  items: BudgetItem[],
): ClearedRegisterRow[] {
  const sorted = sortItemsByTransactionDate(items);
  let currentBankBalance = beginningBalance;
  const clearedRows: ClearedRegisterRow[] = [];

  for (const item of sorted) {
    if (!item.paid) {
      continue;
    }

    const actualDelta = getActualDelta(item);
    currentBankBalance += actualDelta;
    clearedRows.push({
      item,
      currentBankBalance,
      actualDelta,
    });
  }

  return clearedRows;
}

function buildSpendingPlanForecastAudit(
  items: BudgetItem[],
  plan: SpendingPlanView | null,
  forecastBeforeSp: number,
  todayIso: string,
): SpendingPlanReservationAudit | null {
  if (!plan || plan.status !== "active" || !isActiveSpendingPlanCycle(plan, todayIso)) {
    return null;
  }

  const cycle: SpendingPlanCycleRange = {
    startIso: plan.cycleStartDate,
    endIso: plan.cycleEndDate,
  };

  const planRemainingRaw = computeFlexibleSpendingMetrics(plan).flexibleRemaining;
  const sameCycleAllowanceOverlap = computeSpendingPlanSameCycleLedgerOverlap(plan, items);

  const nextCycleItems = findNextCycleAllowanceBudgetItems(items, cycle);
  const nextCycleRaw = nextCycleItems.reduce(
    (sum, item) => sum + Number(item.budget_amount),
    0,
  );

  const nextCycleScheduledInForecast = nextCycleItems.reduce((sum, item) => {
    if (!item.paid && Number(item.budget_amount) > 0) {
      return sum + Number(item.budget_amount);
    }
    return sum;
  }, 0);

  const nextCycleAdditional = Math.max(0, nextCycleRaw - nextCycleScheduledInForecast);

  return {
    cycle,
    currentSpendingPlanRemaining: {
      label: `${getSpendingPlanDisplayName(plan)} — Flexible Spending Remaining`,
      amount: planRemainingRaw,
      additionalProjectedDeduction: 0,
    },
    nextCycleAllowance: {
      label: "Next-cycle Jennifer allowance",
      amount: nextCycleRaw,
      additionalProjectedDeduction: nextCycleAdditional,
    },
    sameCycleOverlapRemoved: sameCycleAllowanceOverlap,
    totalAdditionalProjectedDeduction: 0,
    ledgerProjectedEndingBeforeAdjustments: forecastBeforeSp,
    adjustedProjectedEndingBalance: forecastBeforeSp,
  };
}

function isLinkedBankCleared(item: BudgetItem): boolean {
  return (item as BudgetItem & { linkedBankCleared?: boolean }).linkedBankCleared === true;
}

function roundDisplayMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Unspent part of a cleared bill or other non-envelope line.
 * Envelope expenses keep that remainder on the category reserve instead.
 * Income remainder is the same-row expected-income line.
 * A hand-marked cleared actual and a linked bank charge both count.
 */
function plannedRemainder(item: BudgetItem): number {
  const countsAsCleared = item.paid || isLinkedBankCleared(item);
  if (!countsAsCleared || item.type === "income" || item.type === "savings") {
    return 0;
  }
  if (isExpenseCategoryEnvelopeRow(item)) {
    return 0;
  }
  if (item.actual_amount == null) {
    return 0;
  }
  const budget = Number(item.budget_amount);
  const actual = Number(item.actual_amount);
  return roundDisplayMoney(Math.max(0, budget - actual));
}

function planCycleEndForCategory(
  category: string,
  plans: SpendingPlanView[],
): string | null {
  const normalized = normalizeCategoryIdentity(category);
  for (const plan of plans) {
    const covered = plan.categories.some(
      (row) => normalizeCategoryIdentity(row.category) === normalized,
    );
    if (covered && plan.cycleEndDate) {
      return plan.cycleEndDate;
    }
  }
  return null;
}

/** Date a remaining-planned row inside the cycle, otherwise on the budget line's own date. */
function reserveLineDate(
  category: string,
  items: BudgetItem[],
  plans: SpendingPlanView[],
  fallback: string | null = null,
): string | null {
  const cycleEnd = planCycleEndForCategory(category, plans);
  if (cycleEnd) {
    return cycleEnd;
  }
  if (fallback) {
    return fallback;
  }
  const normalized = normalizeCategoryIdentity(category);
  const dated = items.find(
    (item) =>
      normalizeCategoryIdentity(item.category) === normalized &&
      item.transaction_date &&
      Number(item.budget_amount) > 0,
  );
  return dated?.transaction_date ?? null;
}

export function buildForecastRegister(
  forecastAnchorBankBalance: number,
  items: BudgetItem[],
  plans: SpendingPlansForForecast = null,
  todayIso: string = getTodayIsoDate(),
): Omit<ForecastRegisterResult, "clearedRows"> & {
  forecastLines: ForecastRegisterLine[];
  forecastEndingBalance: number;
} {
  const activePlans = getActiveSpendingPlansInCycle(
    normalizeSpendingPlansForForecast(plans),
    todayIso,
  );
  const sorted = sortItemsByTransactionDate(items);
  const expenseCategories = new Set<string>();

  for (const item of items) {
    if (item.type === "expense") {
      expenseCategories.add(normalizeCategoryIdentity(item.category));
    }
  }

  const categoryReserveAudit = [...expenseCategories]
    .sort((left, right) => left.localeCompare(right))
    .map((category) =>
      computeExpenseCategoryReserve(
        items.find(
          (item) =>
            item.type === "expense" &&
            normalizeCategoryIdentity(item.category) === category,
        )?.category ?? category,
        items,
      ),
    );

  const draftLines: Omit<ForecastRegisterLine, "forecastRunningBalance">[] = [];

  for (const item of sorted) {
    const role = classifyBudgetItem(item);
    if (item.paid) {
      const remainder = plannedRemainder(item);
      if (remainder > 0) {
        draftLines.push({
          id: `${SYNTHETIC_ID_PREFIX}linked-remainder:${item.id}`,
          kind: "scheduled_expense",
          label: `${item.name} — Remaining Planned`,
          category: item.category,
          transactionDate: reserveLineDate(
            item.category,
            sorted,
            activePlans,
            item.transaction_date,
          ),
          forecastDelta: getCheckingLedgerDelta(item, remainder),
          isCalculatedReserve: true,
          overBy: null,
          role: "cleared_transaction",
          ...realForecastLineFields(item),
        });
      }
      continue;
    }

    if (role === "scheduled_income") {
      continue;
    }

    if (role === "scheduled_bill" || role === "scheduled_expense") {
      const forecastDelta = getRealPendingForecastDelta(item);
      if (forecastDelta === 0) {
        continue;
      }
      draftLines.push({
        id: item.id,
        kind: "scheduled_expense",
        label: item.name,
        category: item.category,
        transactionDate: item.transaction_date,
        forecastDelta,
        isCalculatedReserve: false,
        overBy: null,
        role,
        ...realForecastLineFields(item),
      });
      continue;
    }

    if (role === "pending_transaction") {
      const forecastDelta = getRealPendingForecastDelta(item);
      if (forecastDelta !== 0) {
        draftLines.push({
          id: item.id,
          kind: "scheduled_expense",
          label: item.name,
          category: item.category,
          transactionDate: item.transaction_date,
          forecastDelta,
          isCalculatedReserve: false,
          overBy: null,
          role,
          ...realForecastLineFields(item),
        });
      }
      continue;
    }

    if (role === "savings_transfer") {
      const forecastDelta = getRealPendingForecastDelta(item);
      if (forecastDelta !== 0) {
        draftLines.push({
          id: item.id,
          kind: "scheduled_expense",
          label: item.name,
          category: item.category,
          transactionDate: item.transaction_date,
          forecastDelta,
          isCalculatedReserve: false,
          overBy: null,
          role,
          ...realForecastLineFields(item),
        });
      }
      continue;
    }

    if (role === "other" && item.loan_id) {
      const forecastDelta = getRealPendingForecastDelta(item);
      if (forecastDelta !== 0) {
        draftLines.push({
          id: item.id,
          kind: "scheduled_expense",
          label: item.name,
          category: item.category,
          transactionDate: item.transaction_date,
          forecastDelta,
          isCalculatedReserve: false,
          overBy: null,
          role,
          ...realForecastLineFields(item),
        });
      }
    }
  }

  for (const audit of categoryReserveAudit) {
    const categoryKey = normalizeCategoryIdentity(audit.category);

    const flexiblePlanOwner = activePlans.find((plan) =>
      isFlexibleSpendingPlanCategory(plan, audit.category),
    );
    if (flexiblePlanOwner) {
      continue;
    }

    const trackedPlanOwner = activePlans.find((plan) =>
      isTrackedSpendingPlanCategory(plan, audit.category),
    );
    if (trackedPlanOwner) {
      const planCycleLabel = `Cycle: ${formatCycleDateRange(
        trackedPlanOwner.cycleStartDate,
        trackedPlanOwner.cycleEndDate,
      )}`;
      const planOwnerLabel = getSpendingPlanDisplayName(trackedPlanOwner);
      const trackedDeduction = getTrackedCategoryForecastDeduction(
        trackedPlanOwner,
        audit.category,
      );
      if (trackedDeduction > 0) {
        draftLines.push({
          id: `${SYNTHETIC_ID_PREFIX}sp:tracked:${trackedPlanOwner.id}:${categoryKey}`,
          kind: "spending_plan_current",
          label: `${planOwnerLabel} — ${audit.category} Remaining`,
          category: audit.category,
          transactionDate: trackedPlanOwner.cycleEndDate,
          forecastDelta: -trackedDeduction,
          isCalculatedReserve: true,
          overBy: null,
          role: "calculated",
          ...spendingPlanReserveLineFields(trackedPlanOwner, planCycleLabel),
        });
      } else if (audit.overBy > 0) {
        draftLines.push({
          id: `${SYNTHETIC_ID_PREFIX}expense-over:${categoryKey}`,
          kind: "category_expense_reserve",
          label: `${audit.category} — Over by ${formatCurrency(audit.overBy)}`,
          category: audit.category,
          transactionDate: reserveLineDate(audit.category, sorted, activePlans),
          forecastDelta: 0,
          isCalculatedReserve: true,
          overBy: audit.overBy,
          role: "calculated",
          ...categoryReserveLineFields(audit),
        });
      }
      continue;
    }

    if (audit.remainingReserve > 0) {
      draftLines.push({
        id: `${SYNTHETIC_ID_PREFIX}expense-reserve:${categoryKey}`,
        kind: "category_expense_reserve",
        label: `${audit.category} — Remaining Budget`,
        category: audit.category,
        transactionDate: reserveLineDate(audit.category, sorted, activePlans),
        forecastDelta: -audit.remainingReserve,
        isCalculatedReserve: true,
        overBy: null,
        role: "calculated",
        ...categoryReserveLineFields(audit),
      });
    } else if (audit.overBy > 0 && audit.categoryBudget > 0) {
      draftLines.push({
        id: `${SYNTHETIC_ID_PREFIX}expense-over:${categoryKey}`,
        kind: "category_expense_reserve",
        label: `${audit.category} — Over by ${formatCurrency(audit.overBy)}`,
        category: audit.category,
        transactionDate: reserveLineDate(audit.category, sorted, activePlans),
        forecastDelta: 0,
        isCalculatedReserve: true,
        overBy: audit.overBy,
        role: "calculated",
        ...categoryReserveLineFields(audit),
      });
    }
  }

  for (const plan of activePlans) {
    const flexibleRemaining = getSpendingPlanFlexibleSpendingLeft(plan);
    const planCycleLabel = `Cycle: ${formatCycleDateRange(
      plan.cycleStartDate,
      plan.cycleEndDate,
    )}`;
    const planOwnerLabel = getSpendingPlanDisplayName(plan);

    if (flexibleRemaining > 0) {
      const forecastDelta = -flexibleRemaining;
      devAssertFlexibleForecastMatchesSpendingPlanPage(plan, forecastDelta);
      draftLines.push({
        id: `${SYNTHETIC_ID_PREFIX}sp:flexible-pool:${plan.id}`,
        kind: "spending_plan_flexible_reserve",
        label: `${planOwnerLabel} — Flexible Spending Remaining`,
        category: "Spending Plan",
        transactionDate: plan.cycleEndDate,
        forecastDelta,
        isCalculatedReserve: true,
        overBy: null,
        role: "calculated",
        ...spendingPlanReserveLineFields(plan, planCycleLabel),
      });
    }
  }

  for (const item of sorted) {
    if (item.type !== "income") {
      continue;
    }

    const remaining = computeIncomeRowRemainingExpected(item);
    if (remaining <= 0) {
      continue;
    }

    const onSameRowPartial = item.paid && remaining < Number(item.budget_amount);
    draftLines.push({
      id: onSameRowPartial ? `${SYNTHETIC_ID_PREFIX}income-row:${item.id}` : item.id,
      kind: "scheduled_income",
      label: onSameRowPartial ? `${item.name} — Remaining Expected Income` : item.name,
      category: item.category,
      transactionDate: item.transaction_date,
      forecastDelta: remaining,
      isCalculatedReserve: onSameRowPartial,
      overBy: null,
      role: item.paid ? "cleared_transaction" : classifyBudgetItem(item),
      ...realForecastLineFields(item),
    });
  }

  draftLines.sort((left, right) =>
    compareForecastLines(
      { ...left, forecastRunningBalance: 0 },
      { ...right, forecastRunningBalance: 0 },
    ),
  );

  let forecastRunningBalance = forecastAnchorBankBalance;
  const forecastLines: ForecastRegisterLine[] = draftLines.map((line) => {
    forecastRunningBalance += line.forecastDelta;
    return {
      ...line,
      forecastRunningBalance,
    };
  });

  const forecastBeforeSp = forecastRunningBalance;
  const primaryPlan = getPrimaryActivePlanForPace(activePlans) ?? activePlans[0] ?? null;
  const spendingPlanAudit =
    primaryPlan !== null
      ? buildSpendingPlanForecastAudit(items, primaryPlan, forecastBeforeSp, todayIso)
      : null;

  for (const plan of activePlans) {
    const planAudit = buildSpendingPlanForecastAudit(items, plan, forecastBeforeSp, todayIso);
    if (planAudit && planAudit.nextCycleAllowance.additionalProjectedDeduction > 0) {
      forecastRunningBalance -= planAudit.nextCycleAllowance.additionalProjectedDeduction;
      forecastLines.push({
        id: `${SYNTHETIC_ID_PREFIX}sp:allowance:${plan.id}`,
        kind: "spending_plan_allowance",
        label: planAudit.nextCycleAllowance.label,
        category: "Allowance",
        transactionDate: null,
        forecastDelta: -planAudit.nextCycleAllowance.additionalProjectedDeduction,
        forecastRunningBalance,
        isCalculatedReserve: true,
        overBy: null,
        role: "calculated",
        ...spendingPlanReserveLineFields(plan, null),
      });
    }
  }

  const forecastEndingBalance = forecastRunningBalance;

  if (spendingPlanAudit) {
    spendingPlanAudit.ledgerProjectedEndingBeforeAdjustments = forecastEndingBalance;
    spendingPlanAudit.adjustedProjectedEndingBalance = forecastEndingBalance;
  }

  return {
    forecastLines,
    forecastAnchorBankBalance,
    forecastEndingBalance,
    spendingPlanAudit,
    categoryReserveAudit,
  };
}

/** Full ledger view: CBB from cleared history; forecast from anchor balance. */
export function buildBudgetForecastView(
  beginningBalance: number,
  items: BudgetItem[],
  plans: SpendingPlansForForecast = null,
  todayIso: string = getTodayIsoDate(),
): ForecastRegisterResult & { currentBankBalance: number } {
  const clearedRows = buildClearedRegister(beginningBalance, items);
  const currentBankBalance =
    clearedRows.length > 0
      ? clearedRows[clearedRows.length - 1]!.currentBankBalance
      : beginningBalance;

  const register = buildForecastRegister(currentBankBalance, items, plans, todayIso);

  return {
    clearedRows,
    ...register,
    currentBankBalance,
  };
}

export function getItemTransactionDateKey(item: BudgetItem): string {
  if (!item.transaction_date) {
    return "9999-12-31";
  }
  return normalizeTransactionDate(item.transaction_date);
}

export function isNextCycleAllowanceItem(
  item: BudgetItem,
  cycleEndIso: string,
): boolean {
  if (item.paid || !isAllowanceBudgetItem(item)) {
    return false;
  }
  const date = item.transaction_date;
  if (!date) {
    return false;
  }
  return isIsoDateAfterCycleEnd(normalizeTransactionDate(date), cycleEndIso);
}
