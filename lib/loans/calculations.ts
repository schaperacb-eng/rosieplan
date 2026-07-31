import type {
  AmortizationRow,
  DebtSnapshot,
  DebtType,
  ExtraPaymentPlannerResult,
  Loan,
  LoanAdjustment,
  LoanPayment,
  LoanProgress,
  PaymentFrequency,
  PaymentSplit,
} from "@/lib/types/loan";
import { mapLegacyLoanTypeToDebtType } from "@/lib/loans/utils";

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculatePeriodicInterestRate(
  annualInterestRate: number,
  frequency: PaymentFrequency,
): number {
  const periodsPerYear =
    frequency === "monthly" ? 12 : frequency === "biweekly" ? 26 : 52;

  return annualInterestRate / periodsPerYear / 100;
}

export function calculateInterestForPayment(
  beginningBalance: number,
  annualInterestRate: number,
  frequency: PaymentFrequency,
): number {
  if (beginningBalance <= 0 || annualInterestRate <= 0) {
    return 0;
  }

  const periodicRate = calculatePeriodicInterestRate(
    annualInterestRate,
    frequency,
  );
  return roundCurrency(beginningBalance * periodicRate);
}

export function calculatePrincipalForPayment(
  paymentAmount: number,
  interestAmount: number,
  extraPrincipal = 0,
  beginningBalance = 0,
): number {
  const scheduledPrincipal = roundCurrency(paymentAmount - interestAmount);
  const totalPrincipal = roundCurrency(
    Math.max(0, scheduledPrincipal) + extraPrincipal,
  );

  return roundCurrency(Math.min(totalPrincipal, beginningBalance));
}

export function calculatePaymentSplit(input: {
  beginningBalance: number;
  paymentAmount: number;
  annualInterestRate: number;
  frequency: PaymentFrequency;
  extraPrincipal?: number;
  principalOverride?: number | null;
  interestOverride?: number | null;
  paymentType?: string;
}): PaymentSplit {
  const extraPrincipal = roundCurrency(input.extraPrincipal ?? 0);
  const beginningBalance = roundCurrency(Math.max(0, input.beginningBalance));

  if (beginningBalance <= 0) {
    return {
      totalPayment: roundCurrency(input.paymentAmount),
      interestAmount: 0,
      principalAmount: 0,
      extraPrincipal: 0,
      beginningBalance: 0,
      endingBalance: 0,
      warning: "This loan already has a zero balance.",
    };
  }

  if (input.paymentType === "extra_principal") {
    const principalAmount = roundCurrency(
      Math.min(input.paymentAmount, beginningBalance),
    );
    return {
      totalPayment: roundCurrency(input.paymentAmount),
      interestAmount: 0,
      principalAmount,
      extraPrincipal: 0,
      beginningBalance,
      endingBalance: roundCurrency(beginningBalance - principalAmount),
      warning: null,
    };
  }

  if (
    input.paymentType === "manual_split" &&
    input.principalOverride !== null &&
    input.principalOverride !== undefined &&
    input.interestOverride !== null &&
    input.interestOverride !== undefined
  ) {
    const principalAmount = roundCurrency(
      Math.min(input.principalOverride + extraPrincipal, beginningBalance),
    );
    const interestAmount = roundCurrency(input.interestOverride);
    const totalPayment = roundCurrency(principalAmount + interestAmount);

    return {
      totalPayment,
      interestAmount,
      principalAmount,
      extraPrincipal: roundCurrency(
        Math.min(extraPrincipal, beginningBalance - input.principalOverride),
      ),
      beginningBalance,
      endingBalance: roundCurrency(beginningBalance - principalAmount),
      warning: null,
    };
  }

  const interestAmount =
    input.interestOverride !== null && input.interestOverride !== undefined
      ? roundCurrency(input.interestOverride)
      : calculateInterestForPayment(
          beginningBalance,
          input.annualInterestRate,
          input.frequency,
        );

  let warning: string | null = null;
  if (input.paymentAmount > 0 && input.paymentAmount < interestAmount) {
    warning =
      "This payment is less than the accrued interest, so no principal will be applied.";
  }

  const payoffCap = roundCurrency(beginningBalance + interestAmount);
  const totalPayment = roundCurrency(Math.min(input.paymentAmount, payoffCap));
  const scheduledPrincipal = roundCurrency(Math.max(0, totalPayment - interestAmount));
  const appliedExtra = roundCurrency(
    Math.min(extraPrincipal, Math.max(0, beginningBalance - scheduledPrincipal)),
  );
  const totalPrincipalApplied = roundCurrency(
    Math.min(scheduledPrincipal + appliedExtra, beginningBalance),
  );
  const principalAmount = roundCurrency(
    Math.min(scheduledPrincipal, totalPrincipalApplied),
  );
  const appliedExtraPrincipal = roundCurrency(
    totalPrincipalApplied - principalAmount,
  );

  return {
    totalPayment,
    interestAmount: roundCurrency(totalPayment - totalPrincipalApplied),
    principalAmount,
    extraPrincipal: appliedExtraPrincipal,
    beginningBalance,
    endingBalance: roundCurrency(beginningBalance - totalPrincipalApplied),
    warning,
  };
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function addPaymentPeriod(
  dateKey: string,
  frequency: PaymentFrequency,
  dueDay: number | null,
): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const current = new Date(year, month - 1, day);

  if (frequency === "monthly") {
    const nextMonth = new Date(year, month, 1);
    const targetDay = dueDay ?? day;
    const daysInTargetMonth = getDaysInMonth(
      nextMonth.getFullYear(),
      nextMonth.getMonth() + 1,
    );
    nextMonth.setDate(Math.min(targetDay, daysInTargetMonth));
    return formatDateKey(nextMonth);
  }

  const daysToAdd = frequency === "biweekly" ? 14 : 7;
  current.setDate(current.getDate() + daysToAdd);
  return formatDateKey(current);
}

export function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getTodayDateKey(): string {
  return formatDateKey(new Date());
}

export function resolveBalanceAsOfDate(balanceAsOfDate: string | null | undefined): string {
  return balanceAsOfDate ?? getTodayDateKey();
}

export type LoanScheduleFields = Pick<
  Loan,
  | "original_balance"
  | "current_balance"
  | "regular_payment"
  | "annual_interest_rate"
  | "payment_frequency"
  | "first_payment_date"
  | "due_day"
  | "term_months"
  | "planned_extra_payment"
  | "balance_as_of_date"
>;

export function termMonthsToMaxPayments(
  termMonths: number | null | undefined,
  frequency: PaymentFrequency,
): number {
  if (!termMonths || termMonths <= 0) {
    return 360;
  }

  if (frequency === "monthly") {
    return termMonths;
  }

  if (frequency === "biweekly") {
    return Math.ceil((termMonths * 26) / 12);
  }

  return Math.ceil((termMonths * 52) / 12);
}

export function getProjectionStartDate(input: {
  balanceAsOfDate: string | null | undefined;
  firstPaymentDate: string | null;
  frequency: PaymentFrequency;
  dueDay: number | null;
}): string {
  const asOfDate = resolveBalanceAsOfDate(input.balanceAsOfDate);

  if (!input.firstPaymentDate) {
    return asOfDate;
  }

  let dueDate = input.firstPaymentDate;
  let guard = 0;

  while (dueDate < asOfDate && guard < 10000) {
    dueDate = addPaymentPeriod(dueDate, input.frequency, input.dueDay);
    guard += 1;
  }

  return dueDate;
}

export function calculateScheduledMaturityDate(input: {
  firstPaymentDate: string | null;
  termMonths: number | null;
  frequency: PaymentFrequency;
  dueDay: number | null;
}): string | null {
  if (!input.firstPaymentDate || !input.termMonths || input.termMonths <= 0) {
    return null;
  }

  const paymentCount = termMonthsToMaxPayments(input.termMonths, input.frequency);
  let dueDate = input.firstPaymentDate;

  for (let paymentNumber = 1; paymentNumber < paymentCount; paymentNumber += 1) {
    dueDate = addPaymentPeriod(dueDate, input.frequency, input.dueDay);
  }

  return dueDate;
}

export function generateHistoricalAmortizationSchedule(
  loan: LoanScheduleFields,
): AmortizationRow[] {
  if (!loan.first_payment_date) {
    return [];
  }

  return generateAmortizationSchedule({
    beginningBalance: Number(loan.original_balance),
    regularPayment: Number(loan.regular_payment),
    annualInterestRate: Number(loan.annual_interest_rate),
    frequency: loan.payment_frequency,
    firstPaymentDate: loan.first_payment_date,
    dueDay: loan.due_day,
    extraPerPeriod: 0,
    maxPayments: termMonthsToMaxPayments(loan.term_months, loan.payment_frequency),
  });
}

export function generateRemainingPayoffProjection(
  loan: LoanScheduleFields,
  options?: {
    extraPerPeriod?: number;
    oneTimeExtraPayment?: number;
    oneTimeExtraDate?: string | null;
    maxPayments?: number;
  },
): AmortizationRow[] {
  if (Number(loan.current_balance) <= 0) {
    return [];
  }

  return generateAmortizationSchedule({
    beginningBalance: Number(loan.current_balance),
    regularPayment: Number(loan.regular_payment),
    annualInterestRate: Number(loan.annual_interest_rate),
    frequency: loan.payment_frequency,
    firstPaymentDate: getProjectionStartDate({
      balanceAsOfDate: loan.balance_as_of_date,
      firstPaymentDate: loan.first_payment_date,
      frequency: loan.payment_frequency,
      dueDay: loan.due_day,
    }),
    dueDay: loan.due_day,
    extraPerPeriod: roundCurrency(
      options?.extraPerPeriod ?? Number(loan.planned_extra_payment ?? 0),
    ),
    oneTimeExtraPayment: options?.oneTimeExtraPayment,
    oneTimeExtraDate: options?.oneTimeExtraDate,
    maxPayments: options?.maxPayments ?? 600,
  });
}

export function buildPayoffProjectionInput(
  loan: LoanScheduleFields,
): {
  currentBalance: number;
  regularPayment: number;
  annualInterestRate: number;
  frequency: PaymentFrequency;
  balanceAsOfDate: string | null;
  firstPaymentDate: string | null;
  dueDay: number | null;
  extraPerPeriod: number;
} {
  return {
    currentBalance: Number(loan.current_balance),
    regularPayment: Number(loan.regular_payment),
    annualInterestRate: Number(loan.annual_interest_rate),
    frequency: loan.payment_frequency,
    balanceAsOfDate: loan.balance_as_of_date,
    firstPaymentDate: loan.first_payment_date,
    dueDay: loan.due_day,
    extraPerPeriod: Number(loan.planned_extra_payment ?? 0),
  };
}

export function calculateRemainingTerm(input: {
  currentBalance: number;
  regularPayment: number;
  annualInterestRate: number;
  frequency: PaymentFrequency;
  balanceAsOfDate?: string | null;
  firstPaymentDate?: string | null;
  dueDay?: number | null;
  extraPerPeriod?: number;
  oneTimeExtraPayment?: number;
  oneTimeExtraDate?: string | null;
}): number {
  if (input.currentBalance <= 0) {
    return 0;
  }

  const schedule = generateRemainingPayoffProjection(
    {
      original_balance: input.currentBalance,
      current_balance: input.currentBalance,
      regular_payment: input.regularPayment,
      annual_interest_rate: input.annualInterestRate,
      payment_frequency: input.frequency,
      first_payment_date: input.firstPaymentDate ?? null,
      due_day: input.dueDay ?? null,
      term_months: null,
      planned_extra_payment: input.extraPerPeriod ?? 0,
      balance_as_of_date: input.balanceAsOfDate ?? null,
    },
    {
      extraPerPeriod: input.extraPerPeriod ?? 0,
      oneTimeExtraPayment: input.oneTimeExtraPayment,
      oneTimeExtraDate: input.oneTimeExtraDate,
    },
  );

  return schedule.length;
}

export function calculateProjectedPayoffDate(input: {
  currentBalance: number;
  regularPayment: number;
  annualInterestRate: number;
  frequency: PaymentFrequency;
  balanceAsOfDate?: string | null;
  firstPaymentDate: string | null;
  dueDay: number | null;
  extraPerPeriod?: number;
  oneTimeExtraPayment?: number;
  oneTimeExtraDate?: string | null;
}): string | null {
  if (input.currentBalance <= 0) {
    return null;
  }

  const schedule = generateRemainingPayoffProjection(
    {
      original_balance: input.currentBalance,
      current_balance: input.currentBalance,
      regular_payment: input.regularPayment,
      annual_interest_rate: input.annualInterestRate,
      payment_frequency: input.frequency,
      first_payment_date: input.firstPaymentDate,
      due_day: input.dueDay,
      term_months: null,
      planned_extra_payment: input.extraPerPeriod ?? 0,
      balance_as_of_date: input.balanceAsOfDate ?? null,
    },
    {
      extraPerPeriod: input.extraPerPeriod ?? 0,
      oneTimeExtraPayment: input.oneTimeExtraPayment,
      oneTimeExtraDate: input.oneTimeExtraDate,
    },
  );

  if (schedule.length === 0) {
    return null;
  }

  return schedule[schedule.length - 1].dueDate;
}

export function generateAmortizationSchedule(input: {
  beginningBalance: number;
  regularPayment: number;
  annualInterestRate: number;
  frequency: PaymentFrequency;
  firstPaymentDate: string;
  dueDay: number | null;
  extraPerPeriod?: number;
  oneTimeExtraPayment?: number;
  oneTimeExtraDate?: string | null;
  maxPayments?: number;
}): AmortizationRow[] {
  const rows: AmortizationRow[] = [];
  let balance = roundCurrency(input.beginningBalance);
  let dueDate = input.firstPaymentDate;
  const maxPayments = input.maxPayments ?? 360;
  const extraPerPeriod = roundCurrency(input.extraPerPeriod ?? 0);
  const oneTimeExtra = roundCurrency(input.oneTimeExtraPayment ?? 0);

  for (let paymentNumber = 1; paymentNumber <= maxPayments && balance > 0; paymentNumber += 1) {
    const oneTimeForThisPeriod =
      oneTimeExtra > 0 && input.oneTimeExtraDate === dueDate ? oneTimeExtra : 0;

    const split = calculatePaymentSplit({
      beginningBalance: balance,
      paymentAmount: input.regularPayment,
      annualInterestRate: input.annualInterestRate,
      frequency: input.frequency,
      extraPrincipal: roundCurrency(extraPerPeriod + oneTimeForThisPeriod),
      paymentType: "regular_payment",
    });

    rows.push({
      paymentNumber,
      dueDate,
      beginningBalance: split.beginningBalance,
      payment: split.totalPayment,
      principal: split.principalAmount,
      interest: split.interestAmount,
      extraPrincipal: split.extraPrincipal,
      endingBalance: split.endingBalance,
    });

    balance = split.endingBalance;
    dueDate = addPaymentPeriod(dueDate, input.frequency, input.dueDay);

    if (split.totalPayment <= 0 && extraPerPeriod <= 0 && oneTimeForThisPeriod <= 0) {
      break;
    }
  }

  return rows;
}

export function calculateTotalRemainingInterest(input: {
  currentBalance: number;
  regularPayment: number;
  annualInterestRate: number;
  frequency: PaymentFrequency;
  balanceAsOfDate?: string | null;
  firstPaymentDate: string | null;
  dueDay: number | null;
  extraPerPeriod?: number;
  oneTimeExtraPayment?: number;
  oneTimeExtraDate?: string | null;
}): number {
  const schedule = generateRemainingPayoffProjection(
    {
      original_balance: input.currentBalance,
      current_balance: input.currentBalance,
      regular_payment: input.regularPayment,
      annual_interest_rate: input.annualInterestRate,
      payment_frequency: input.frequency,
      first_payment_date: input.firstPaymentDate,
      due_day: input.dueDay,
      term_months: null,
      planned_extra_payment: input.extraPerPeriod ?? 0,
      balance_as_of_date: input.balanceAsOfDate ?? null,
    },
    {
      extraPerPeriod: input.extraPerPeriod ?? 0,
      oneTimeExtraPayment: input.oneTimeExtraPayment,
      oneTimeExtraDate: input.oneTimeExtraDate,
    },
  );

  return roundCurrency(
    schedule.reduce((sum, row) => sum + row.interest, 0),
  );
}

export function calculateInterestSavings(
  currentRemainingInterest: number,
  newRemainingInterest: number,
): number {
  return roundCurrency(
    Math.max(0, currentRemainingInterest - newRemainingInterest),
  );
}

export function calculateLoanProgress(loan: Pick<Loan, "original_balance" | "current_balance">): LoanProgress {
  const originalBalance = roundCurrency(Number(loan.original_balance));
  const currentBalance = roundCurrency(Number(loan.current_balance));
  const amountPaidOff = roundCurrency(
    Math.max(0, originalBalance - currentBalance),
  );
  const percentPaidOff =
    originalBalance > 0
      ? roundCurrency((amountPaidOff / originalBalance) * 100)
      : 0;

  return {
    percentPaidOff,
    amountPaidOff,
    currentBalance,
    originalBalance,
  };
}

export function calculateWeightedAverageInterestRate(
  loans: Pick<Loan, "current_balance" | "annual_interest_rate" | "status">[],
): number {
  const activeLoans = loans.filter(
    (loan) => loan.status === "active" && Number(loan.current_balance) > 0,
  );

  const totalDebt = activeLoans.reduce(
    (sum, loan) => sum + Number(loan.current_balance),
    0,
  );

  if (totalDebt <= 0) {
    return 0;
  }

  const weightedSum = activeLoans.reduce(
    (sum, loan) =>
      sum + Number(loan.current_balance) * Number(loan.annual_interest_rate),
    0,
  );

  return roundCurrency(weightedSum / totalDebt);
}

export function calculateDebtFreeDate(
  loans: Pick<
    Loan,
    | "current_balance"
    | "regular_payment"
    | "annual_interest_rate"
    | "payment_frequency"
    | "first_payment_date"
    | "due_day"
    | "status"
    | "planned_extra_payment"
    | "balance_as_of_date"
  >[],
): string | null {
  const payoffDates = loans
    .filter((loan) => loan.status === "active" && Number(loan.current_balance) > 0)
    .map((loan) =>
      calculateProjectedPayoffDate({
        currentBalance: Number(loan.current_balance),
        regularPayment: Number(loan.regular_payment),
        annualInterestRate: Number(loan.annual_interest_rate),
        frequency: loan.payment_frequency,
        balanceAsOfDate: loan.balance_as_of_date,
        firstPaymentDate: loan.first_payment_date,
        dueDay: loan.due_day,
        extraPerPeriod: Number(loan.planned_extra_payment ?? 0),
      }),
    )
    .filter((date): date is string => !!date);

  if (payoffDates.length === 0) {
    return null;
  }

  return payoffDates.sort((left, right) => right.localeCompare(left))[0];
}

export function calculateDebtSnapshot(input: {
  loans: Loan[];
  paymentsThisYear: LoanPayment[];
  yearStartBalancesKnown: boolean;
  yearStartTotalBalance: number | null;
}): DebtSnapshot {
  const activeLoans = input.loans.filter((loan) => loan.status === "active");
  const totalDebt = roundCurrency(
    activeLoans.reduce((sum, loan) => sum + Number(loan.current_balance), 0),
  );
  const totalRegularPayments = roundCurrency(
    activeLoans.reduce((sum, loan) => sum + Number(loan.regular_payment), 0),
  );

  let debtReductionThisYear: number | null = null;
  let debtReductionMessage: string | null = null;

  if (input.yearStartBalancesKnown && input.yearStartTotalBalance !== null) {
    debtReductionThisYear = roundCurrency(
      input.yearStartTotalBalance - totalDebt,
    );
  } else if (input.paymentsThisYear.length > 0) {
    const principalPaidThisYear = roundCurrency(
      input.paymentsThisYear.reduce(
        (sum, payment) =>
          sum + Number(payment.principal_amount) + Number(payment.extra_principal),
        0,
      ),
    );
    debtReductionThisYear = principalPaidThisYear;
    debtReductionMessage =
      "Estimated from principal paid this year because year-start balances were not recorded.";
  } else {
    debtReductionMessage =
      "Debt reduction this year will appear after loan payments are recorded.";
  }

  return {
    totalDebt,
    totalRegularPayments,
    weightedAverageInterestRate: calculateWeightedAverageInterestRate(input.loans),
    debtFreeDate: calculateDebtFreeDate(input.loans),
    debtReductionThisYear,
    debtReductionMessage,
  };
}

export function calculateExtraPaymentPlanner(input: {
  loan: Loan;
  additionalPerPeriod: number;
  oneTimeExtraPayment?: number;
  oneTimeExtraDate?: string | null;
}): ExtraPaymentPlannerResult {
  const projectionInput = buildPayoffProjectionInput(input.loan);

  const currentPayoffDate = calculateProjectedPayoffDate(projectionInput);

  const currentRemainingInterest = calculateTotalRemainingInterest(projectionInput);

  const currentTerm = calculateRemainingTerm({
    currentBalance: projectionInput.currentBalance,
    regularPayment: projectionInput.regularPayment,
    annualInterestRate: projectionInput.annualInterestRate,
    frequency: projectionInput.frequency,
    balanceAsOfDate: projectionInput.balanceAsOfDate,
    firstPaymentDate: projectionInput.firstPaymentDate,
    dueDay: projectionInput.dueDay,
    extraPerPeriod: projectionInput.extraPerPeriod,
  });

  const newExtraPerPeriod = roundCurrency(
    Number(input.loan.planned_extra_payment ?? 0) + input.additionalPerPeriod,
  );
  const oneTimeExtra = roundCurrency(input.oneTimeExtraPayment ?? 0);
  const oneTimeDate = input.oneTimeExtraDate ?? null;

  const newPayoffDate = calculateProjectedPayoffDate({
    ...projectionInput,
    extraPerPeriod: newExtraPerPeriod,
    oneTimeExtraPayment: oneTimeExtra,
    oneTimeExtraDate: oneTimeDate,
  });

  const newRemainingInterest = calculateTotalRemainingInterest({
    ...projectionInput,
    extraPerPeriod: newExtraPerPeriod,
    oneTimeExtraPayment: oneTimeExtra,
    oneTimeExtraDate: oneTimeDate,
  });

  const newTerm = calculateRemainingTerm({
    currentBalance: projectionInput.currentBalance,
    regularPayment: projectionInput.regularPayment,
    annualInterestRate: projectionInput.annualInterestRate,
    frequency: projectionInput.frequency,
    balanceAsOfDate: projectionInput.balanceAsOfDate,
    firstPaymentDate: projectionInput.firstPaymentDate,
    dueDay: projectionInput.dueDay,
    extraPerPeriod: newExtraPerPeriod,
    oneTimeExtraPayment: oneTimeExtra,
    oneTimeExtraDate: oneTimeDate,
  });

  return {
    currentPayoffDate,
    newPayoffDate,
    timeSavedMonths: Math.max(0, currentTerm - newTerm),
    currentRemainingInterest,
    newRemainingInterest,
    interestSaved: calculateInterestSavings(
      currentRemainingInterest,
      newRemainingInterest,
    ),
    paymentsSaved: Math.max(0, currentTerm - newTerm),
  };
}

export function resolveLoanBalanceBaseline(input: {
  openingBalance: number | null | undefined;
  originalBalance: number;
}): number {
  if (
    input.openingBalance !== null &&
    input.openingBalance !== undefined &&
    !Number.isNaN(Number(input.openingBalance))
  ) {
    return roundCurrency(Number(input.openingBalance));
  }

  return roundCurrency(Number(input.originalBalance));
}

function normalizeBalanceEventDate(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  if (/^\d{4}-\d{2}$/.test(trimmed)) {
    return `${trimmed}-01`;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const day = String(parsed.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns true when an event should affect recalculation.
 *
 * When balance_as_of_date is set, only events strictly after that date apply.
 * The baseline opening_balance already reflects everything through balance_as_of_date.
 *
 * When balance_as_of_date is missing (legacy), all dated events apply in order.
 */
export function isAfterBalanceBaseline(
  eventDate: string | null | undefined,
  balanceAsOfDate: string | null | undefined,
): boolean {
  const normalizedEventDate = normalizeBalanceEventDate(eventDate);
  if (!normalizedEventDate) {
    return false;
  }

  const normalizedBaselineDate = normalizeBalanceEventDate(balanceAsOfDate);
  if (!normalizedBaselineDate) {
    return true;
  }

  return normalizedEventDate > normalizedBaselineDate;
}

function applyAdjustmentToBalance(
  balance: number,
  adjustment: Pick<LoanAdjustment, "adjustment_amount" | "adjustment_type">,
): number {
  const amount = roundCurrency(Number(adjustment.adjustment_amount));

  if (adjustment.adjustment_type === "increase_balance") {
    return roundCurrency(balance + amount);
  }

  if (adjustment.adjustment_type === "decrease_balance") {
    return roundCurrency(Math.max(0, balance - amount));
  }

  return roundCurrency(Math.max(0, balance + amount));
}

/**
 * Recalculate current_balance from the latest balance baseline.
 *
 * Formula:
 *   balance = opening_balance (or original_balance when opening is missing)
 *   For each adjustment and payment with date strictly after balance_as_of_date,
 *   in chronological order:
 *     - increase_balance: balance += amount
 *     - decrease_balance: balance -= amount
 *     - correction: balance += signed amount
 *     - payment: balance -= principal_amount + extra_principal
 *
 * original_balance is never used as the recalculation baseline.
 * Historical amortization continues to use original_balance separately.
 */
export function recalculateLoanBalance(input: {
  openingBalance?: number | null;
  originalBalance: number;
  balanceAsOfDate?: string | null;
  payments: Pick<
    LoanPayment,
    "principal_amount" | "extra_principal" | "payment_date"
  >[];
  adjustments: Pick<
    LoanAdjustment,
    "adjustment_amount" | "adjustment_type" | "adjustment_date"
  >[];
}): number {
  let balance = resolveLoanBalanceBaseline({
    openingBalance: input.openingBalance,
    originalBalance: input.originalBalance,
  });

  type BalanceEvent =
    | {
        kind: "adjustment";
        date: string;
        adjustment: Pick<
          LoanAdjustment,
          "adjustment_amount" | "adjustment_type"
        >;
      }
    | {
        kind: "payment";
        date: string;
        payment: Pick<LoanPayment, "principal_amount" | "extra_principal">;
      };

  const events: BalanceEvent[] = [];

  for (const adjustment of input.adjustments) {
    if (!isAfterBalanceBaseline(adjustment.adjustment_date, input.balanceAsOfDate)) {
      continue;
    }

    const date = normalizeBalanceEventDate(adjustment.adjustment_date);
    if (!date) {
      continue;
    }

    events.push({ kind: "adjustment", date, adjustment });
  }

  for (const payment of input.payments) {
    if (!isAfterBalanceBaseline(payment.payment_date, input.balanceAsOfDate)) {
      continue;
    }

    const date = normalizeBalanceEventDate(payment.payment_date);
    if (!date) {
      continue;
    }

    events.push({ kind: "payment", date, payment });
  }

  events.sort((left, right) => left.date.localeCompare(right.date));

  for (const event of events) {
    if (event.kind === "adjustment") {
      balance = applyAdjustmentToBalance(balance, event.adjustment);
      continue;
    }

    balance = roundCurrency(
      Math.max(
        0,
        balance -
          Number(event.payment.principal_amount) -
          Number(event.payment.extra_principal),
      ),
    );
  }

  return roundCurrency(Math.max(0, balance));
}

export function normalizeLoan(record: Record<string, unknown>): Loan {
  return {
    ...(record as Loan),
    annual_interest_rate: Number(
      record.annual_interest_rate ?? record.interest_rate ?? 0,
    ),
    regular_payment: Number(
      record.regular_payment ?? record.monthly_payment ?? 0,
    ),
    planned_extra_payment: Number(record.planned_extra_payment ?? 0),
    current_balance: Number(record.current_balance ?? 0),
    original_balance: Number(record.original_balance ?? 0),
    opening_balance: Number(
      record.opening_balance ?? record.current_balance ?? record.original_balance ?? 0,
    ),
    balance_as_of_date: (record.balance_as_of_date as string | null) ?? null,
    debt_type: (record.debt_type as DebtType | undefined) ??
      mapLegacyLoanTypeToDebtType(record.loan_type as string | undefined),
  };
}
