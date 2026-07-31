import { describe, expect, it } from "vitest";
import {
  buildLoanPaymentRecord,
  buildPaymentSplitForBudgetItem,
  getEffectivePaymentAmount,
  shouldProcessLoanPayment,
} from "@/lib/loans/payment-processing";
import type { BudgetItem } from "@/lib/types/budget";
import type { Loan } from "@/lib/types/loan";

const baseLoan: Loan = {
  id: "loan-1",
  user_id: "user-1",
  asset_id: null,
  name: "Test Loan",
  debt_type: "personal_loan",
  loan_type: "personal_loan",
  lender: null,
  original_balance: 10000,
  current_balance: 10000,
  opening_balance: 10000,
  balance_as_of_date: "2026-01-01",
  annual_interest_rate: 6,
  regular_payment: 500,
  payment_frequency: "monthly",
  start_date: "2026-01-01",
  first_payment_date: "2026-02-01",
  term_months: 24,
  due_day: 1,
  status: "active",
  planned_extra_payment: 0,
  notes: null,
  interest_rate: 6,
  monthly_payment: 500,
  payoff_date: null,
  next_payment_date: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const baseBudgetItem: BudgetItem = {
  id: "item-1",
  budget_id: "budget-1",
  user_id: "user-1",
  name: "Loan Payment",
  category: "Debt",
  type: "expense",
  budget_amount: 500,
  actual_amount: 500,
  paid: true,
  transaction_date: "2026-02-01",
  savings_account_id: null,
  savings_direction: null,
  loan_id: "loan-1",
  loan_payment_type: "regular_payment",
  principal_override: null,
  interest_override: null,
  extra_principal_amount: 0,
  loan_payment_processed: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

describe("loan payment processing", () => {
  it("uses actual amount when present", () => {
    expect(getEffectivePaymentAmount(baseBudgetItem)).toBe(500);
  });

  it("requires cleared loan-linked items for processing", () => {
    expect(shouldProcessLoanPayment(baseBudgetItem)).toBe(true);
    expect(
      shouldProcessLoanPayment({ ...baseBudgetItem, paid: false }),
    ).toBe(false);
    expect(
      shouldProcessLoanPayment({ ...baseBudgetItem, loan_id: null }),
    ).toBe(false);
  });

  it("builds a regular payment split from budget items", () => {
    const split = buildPaymentSplitForBudgetItem(
      baseBudgetItem,
      baseLoan,
      10000,
    );

    expect(split.interestAmount).toBe(50);
    expect(split.principalAmount).toBe(450);
    expect(split.endingBalance).toBe(9550);
  });

  it("treats extra-principal-only payments as all principal", () => {
    const split = buildPaymentSplitForBudgetItem(
      {
        ...baseBudgetItem,
        loan_payment_type: "extra_principal",
        actual_amount: 200,
      },
      baseLoan,
      1000,
    );

    expect(split.interestAmount).toBe(0);
    expect(split.principalAmount).toBe(200);
  });

  it("builds idempotent loan payment records keyed by budget item", () => {
    const split = buildPaymentSplitForBudgetItem(
      baseBudgetItem,
      baseLoan,
      10000,
    );

    const record = buildLoanPaymentRecord({
      userId: "user-1",
      loanId: "loan-1",
      budgetItem: baseBudgetItem,
      split,
      paymentNumber: 1,
    });

    expect(record.budget_item_id).toBe("item-1");
    expect(record.source).toBe("budget");
    expect(record.principal_amount).toBe(450);
    expect(record.interest_amount).toBe(50);
  });

  it("respects manual principal and interest overrides", () => {
    const split = buildPaymentSplitForBudgetItem(
      {
        ...baseBudgetItem,
        loan_payment_type: "manual_split",
        principal_override: 300,
        interest_override: 40,
      },
      baseLoan,
      5000,
    );

    expect(split.principalAmount).toBe(300);
    expect(split.interestAmount).toBe(40);
  });
});
