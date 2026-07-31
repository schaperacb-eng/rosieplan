import { describe, expect, it } from "vitest";
import {
  addPaymentPeriod,
  calculateExtraPaymentPlanner,
  calculateInterestForPayment,
  calculatePaymentSplit,
  calculateProjectedPayoffDate,
  recalculateLoanBalance,
  roundCurrency,
} from "@/lib/loans/calculations";

describe("loan calculations", () => {
  it("calculates standard monthly payment split", () => {
    const split = calculatePaymentSplit({
      beginningBalance: 10000,
      paymentAmount: 500,
      annualInterestRate: 6,
      frequency: "monthly",
      paymentType: "regular_payment",
    });

    expect(split.interestAmount).toBe(50);
    expect(split.principalAmount).toBe(450);
    expect(split.endingBalance).toBe(9550);
  });

  it("handles zero-interest loans", () => {
    const split = calculatePaymentSplit({
      beginningBalance: 1000,
      paymentAmount: 100,
      annualInterestRate: 0,
      frequency: "monthly",
      paymentType: "regular_payment",
    });

    expect(split.interestAmount).toBe(0);
    expect(split.principalAmount).toBe(100);
    expect(split.endingBalance).toBe(900);
  });

  it("handles extra-principal-only payments", () => {
    const split = calculatePaymentSplit({
      beginningBalance: 1000,
      paymentAmount: 200,
      annualInterestRate: 6,
      frequency: "monthly",
      paymentType: "extra_principal",
    });

    expect(split.interestAmount).toBe(0);
    expect(split.principalAmount).toBe(200);
    expect(split.endingBalance).toBe(800);
  });

  it("caps the final payoff payment", () => {
    const split = calculatePaymentSplit({
      beginningBalance: 100,
      paymentAmount: 500,
      annualInterestRate: 6,
      frequency: "monthly",
      paymentType: "regular_payment",
    });

    expect(split.endingBalance).toBe(0);
    expect(split.totalPayment).toBe(roundCurrency(100 + calculateInterestForPayment(100, 6, "monthly")));
  });

  it("warns when payment is less than interest", () => {
    const split = calculatePaymentSplit({
      beginningBalance: 10000,
      paymentAmount: 20,
      annualInterestRate: 6,
      frequency: "monthly",
      paymentType: "regular_payment",
    });

    expect(split.principalAmount).toBe(0);
    expect(split.warning).toContain("less than the accrued interest");
  });

  it("supports biweekly periodic interest", () => {
    const monthly = calculateInterestForPayment(12000, 12, "monthly");
    const biweekly = calculateInterestForPayment(12000, 12, "biweekly");
    expect(biweekly).toBeLessThan(monthly);
  });

  it("supports weekly periodic interest", () => {
    const weekly = calculateInterestForPayment(12000, 12, "weekly");
    expect(weekly).toBeGreaterThan(0);
  });

  it("uses the final day when due day does not exist", () => {
    const nextDate = addPaymentPeriod("2026-01-31", "monthly", 31);
    expect(nextDate).toBe("2026-02-28");
  });

  it("recalculates loan balance from history after the baseline date", () => {
    const balance = recalculateLoanBalance({
      openingBalance: 10000,
      originalBalance: 10000,
      balanceAsOfDate: "2026-01-01",
      payments: [
        {
          principal_amount: 400,
          extra_principal: 50,
          payment_date: "2026-02-01",
        },
        {
          principal_amount: 300,
          extra_principal: 0,
          payment_date: "2026-03-01",
        },
      ],
      adjustments: [
        {
          adjustment_amount: 100,
          adjustment_type: "correction",
          adjustment_date: "2026-02-15",
        },
      ],
    });

    expect(balance).toBe(9350);
  });

  it("preserves existing-loan current balance when original exceeds opening baseline", () => {
    const balance = recalculateLoanBalance({
      openingBalance: 18000,
      originalBalance: 30000,
      payments: [],
      adjustments: [],
    });

    expect(balance).toBe(18000);
  });

  it("does not change calculated balance when only original balance metadata changes", () => {
    const sharedInput = {
      openingBalance: 18000,
      payments: [],
      adjustments: [],
    } as const;

    expect(
      recalculateLoanBalance({
        ...sharedInput,
        originalBalance: 30000,
      }),
    ).toBe(18000);

    expect(
      recalculateLoanBalance({
        ...sharedInput,
        originalBalance: 35000,
      }),
    ).toBe(18000);
  });

  it("reduces balance only by principal recorded after the baseline date", () => {
    const balance = recalculateLoanBalance({
      openingBalance: 18000,
      originalBalance: 30000,
      balanceAsOfDate: "2026-07-01",
      payments: [
        {
          principal_amount: 500,
          extra_principal: 0,
          payment_date: "2026-08-01",
        },
      ],
      adjustments: [],
    });

    expect(balance).toBe(17500);
  });

  it("does not reduce balance for interest-only payments after the baseline date", () => {
    const balance = recalculateLoanBalance({
      openingBalance: 18000,
      originalBalance: 30000,
      balanceAsOfDate: "2026-07-01",
      payments: [
        {
          principal_amount: 0,
          extra_principal: 0,
          payment_date: "2026-08-01",
        },
      ],
      adjustments: [],
    });

    expect(balance).toBe(18000);
  });

  it("applies balance corrections after the baseline date without reverting to original balance", () => {
    const balance = recalculateLoanBalance({
      openingBalance: 18000,
      originalBalance: 30000,
      balanceAsOfDate: "2026-07-01",
      payments: [],
      adjustments: [
        {
          adjustment_amount: -250,
          adjustment_type: "correction",
          adjustment_date: "2026-08-01",
        },
      ],
    });

    expect(balance).toBe(17750);
  });

  it("falls back to original balance when opening balance is unavailable", () => {
    const balance = recalculateLoanBalance({
      openingBalance: null,
      originalBalance: 10000,
      balanceAsOfDate: null,
      payments: [
        {
          principal_amount: 250,
          extra_principal: 0,
          payment_date: "2026-02-01",
        },
      ],
      adjustments: [],
    });

    expect(balance).toBe(9750);
  });

  it("ignores payments on or before the balance baseline date", () => {
    const balance = recalculateLoanBalance({
      openingBalance: 17400,
      originalBalance: 30000,
      balanceAsOfDate: "2026-07-29",
      payments: [
        {
          principal_amount: 500,
          extra_principal: 0,
          payment_date: "2026-07-15",
        },
        {
          principal_amount: 200,
          extra_principal: 0,
          payment_date: "2026-08-01",
        },
      ],
      adjustments: [],
    });

    expect(balance).toBe(17200);
  });

  it("calculates projected payoff date", () => {
    const payoffDate = calculateProjectedPayoffDate({
      currentBalance: 1000,
      regularPayment: 100,
      annualInterestRate: 0,
      frequency: "monthly",
      balanceAsOfDate: "2026-01-01",
      firstPaymentDate: "2026-01-01",
      dueDay: 1,
    });

    expect(payoffDate).toBeTruthy();
  });

  it("calculates interest savings with one-time extra payment", () => {
    const loan = {
      current_balance: 10000,
      regular_payment: 500,
      annual_interest_rate: 6,
      payment_frequency: "monthly" as const,
      first_payment_date: "2026-02-01",
      due_day: 1,
      planned_extra_payment: 0,
      balance_as_of_date: "2026-07-01",
      original_balance: 10000,
      opening_balance: 10000,
      term_months: null,
    };

    const withoutOneTime = calculateExtraPaymentPlanner({
      loan: loan as never,
      additionalPerPeriod: 100,
    });

    const withOneTime = calculateExtraPaymentPlanner({
      loan: loan as never,
      additionalPerPeriod: 100,
      oneTimeExtraPayment: 1000,
      oneTimeExtraDate: "2026-02-01",
    });

    expect(withOneTime.interestSaved).toBeGreaterThanOrEqual(
      withoutOneTime.interestSaved,
    );
  });
});
