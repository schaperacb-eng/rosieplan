import { getTodayDateKey, roundCurrency } from "@/lib/loans/calculations";
import { mapDebtTypeToLegacyLoanType } from "@/lib/loans/utils";
import type { Loan, LoanFormData, LoanStatus } from "@/lib/types/loan";

export function parseSubmittedCurrentBalance(formData: LoanFormData): number {
  return roundCurrency(Number(formData.current_balance));
}

export function isManualBalanceCorrection(
  submittedCurrentBalance: number,
  storedCurrentBalance: number,
): boolean {
  return submittedCurrentBalance !== roundCurrency(storedCurrentBalance);
}

export type LoanMetadataUpdate = {
  name: string;
  lender: string | null;
  debt_type: string;
  original_balance: number;
  annual_interest_rate: number;
  regular_payment: number;
  payment_frequency: string;
  start_date: string | null;
  first_payment_date: string | null;
  term_months: number | null;
  due_day: number | null;
  notes: string | null;
  interest_rate: number;
  monthly_payment: number;
  loan_type: string;
};

export type LoanUpdatePayload = LoanMetadataUpdate & {
  current_balance?: number;
  opening_balance?: number;
  balance_as_of_date?: string;
  status?: LoanStatus;
};

export function buildLoanMetadataUpdate(formData: LoanFormData): LoanMetadataUpdate {
  return {
    name: formData.name.trim(),
    lender: formData.lender?.trim() || null,
    debt_type: formData.debt_type,
    original_balance: formData.original_balance,
    annual_interest_rate: formData.annual_interest_rate,
    regular_payment: formData.regular_payment,
    payment_frequency: formData.payment_frequency,
    start_date: formData.start_date,
    first_payment_date: formData.first_payment_date,
    term_months: formData.term_months,
    due_day: formData.due_day,
    notes: formData.notes?.trim() || null,
    interest_rate: formData.annual_interest_rate,
    monthly_payment: formData.regular_payment,
    loan_type: mapDebtTypeToLegacyLoanType(formData.debt_type),
  };
}

export function buildBalanceCorrectionUpdate(
  correctedBalance: number,
  existingStatus: LoanStatus,
  balanceAsOfDate = getTodayDateKey(),
): {
  current_balance: number;
  opening_balance: number;
  balance_as_of_date: string;
  status: LoanStatus;
} {
  const status: LoanStatus =
    correctedBalance <= 0
      ? "paid_off"
      : existingStatus === "archived"
        ? "archived"
        : "active";

  return {
    current_balance: correctedBalance,
    opening_balance: correctedBalance,
    balance_as_of_date: balanceAsOfDate,
    status,
  };
}

export function buildLoanUpdatePayload(input: {
  formData: LoanFormData;
  storedCurrentBalance: number;
  existingStatus: LoanStatus;
}): {
  balanceCorrection: boolean;
  submittedCurrentBalance: number;
  updatePayload: LoanUpdatePayload;
} {
  const submittedCurrentBalance = parseSubmittedCurrentBalance(input.formData);
  const balanceCorrection = isManualBalanceCorrection(
    submittedCurrentBalance,
    input.storedCurrentBalance,
  );

  const updatePayload: LoanUpdatePayload = {
    ...buildLoanMetadataUpdate(input.formData),
    ...(balanceCorrection
      ? buildBalanceCorrectionUpdate(submittedCurrentBalance, input.existingStatus)
      : {}),
  };

  return {
    balanceCorrection,
    submittedCurrentBalance,
    updatePayload,
  };
}

export function verifySavedLoanBalances(input: {
  submittedCurrentBalance: number;
  savedLoan: Pick<Loan, "current_balance" | "opening_balance" | "original_balance">;
  balanceCorrection: boolean;
}): void {
  if (!input.balanceCorrection) {
    return;
  }

  const savedCurrent = roundCurrency(Number(input.savedLoan.current_balance));
  const savedOpening = roundCurrency(Number(input.savedLoan.opening_balance));

  if (
    savedCurrent !== input.submittedCurrentBalance ||
    savedOpening !== input.submittedCurrentBalance
  ) {
    throw new Error(
      `Loan balance correction did not persist. Expected current_balance and opening_balance to be ${input.submittedCurrentBalance}, but saved current_balance=${savedCurrent} and opening_balance=${savedOpening}.`,
    );
  }
}
