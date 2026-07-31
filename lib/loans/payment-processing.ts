import {
  calculatePaymentSplit,
  recalculateLoanBalance,
  roundCurrency,
} from "@/lib/loans/calculations";
import type { Loan, LoanAdjustment, LoanPayment } from "@/lib/types/loan";
import type { BudgetItem } from "@/lib/types/budget";

export function getEffectivePaymentAmount(item: BudgetItem): number {
  if (item.actual_amount !== null && item.actual_amount !== undefined) {
    return roundCurrency(Number(item.actual_amount));
  }

  return roundCurrency(Number(item.budget_amount));
}

export function shouldProcessLoanPayment(item: BudgetItem): boolean {
  return (
    !!item.loan_id &&
    !!item.loan_payment_type &&
    item.paid &&
    getEffectivePaymentAmount(item) > 0
  );
}

export function buildPaymentSplitForBudgetItem(
  item: BudgetItem,
  loan: Loan,
  beginningBalance: number,
): ReturnType<typeof calculatePaymentSplit> {
  const paymentAmount = getEffectivePaymentAmount(item);

  return calculatePaymentSplit({
    beginningBalance,
    paymentAmount,
    annualInterestRate: Number(loan.annual_interest_rate),
    frequency: loan.payment_frequency,
    extraPrincipal: roundCurrency(Number(item.extra_principal_amount ?? 0)),
    principalOverride: item.principal_override,
    interestOverride: item.interest_override,
    paymentType: item.loan_payment_type ?? undefined,
  });
}

export function buildLoanPaymentRecord(input: {
  userId: string;
  loanId: string;
  budgetItem: BudgetItem;
  split: ReturnType<typeof calculatePaymentSplit>;
  paymentNumber: number | null;
}): Omit<LoanPayment, "id" | "created_at" | "updated_at"> {
  return {
    user_id: input.userId,
    loan_id: input.loanId,
    budget_item_id: input.budgetItem.id,
    payment_date:
      input.budgetItem.transaction_date ??
      new Date().toISOString().split("T")[0],
    total_payment: input.split.totalPayment,
    principal_amount: input.split.principalAmount,
    interest_amount: input.split.interestAmount,
    extra_principal: input.split.extraPrincipal,
    beginning_balance: input.split.beginningBalance,
    ending_balance: input.split.endingBalance,
    payment_number: input.paymentNumber,
    source: "budget",
    notes: null,
  };
}

export function computeLoanBalanceFromHistory(
  loan: Pick<Loan, "opening_balance" | "original_balance" | "balance_as_of_date">,
  payments: Pick<
    LoanPayment,
    "principal_amount" | "extra_principal" | "payment_date"
  >[],
  adjustments: Pick<
    LoanAdjustment,
    "adjustment_amount" | "adjustment_type" | "adjustment_date"
  >[],
): number {
  return recalculateLoanBalance({
    openingBalance: loan.opening_balance,
    originalBalance: Number(loan.original_balance),
    balanceAsOfDate: loan.balance_as_of_date,
    payments,
    adjustments,
  });
}
