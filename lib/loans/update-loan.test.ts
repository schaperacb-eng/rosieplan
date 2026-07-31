import { describe, expect, it } from "vitest";
import {
  buildLoanUpdatePayload,
  isManualBalanceCorrection,
  verifySavedLoanBalances,
} from "@/lib/loans/update-loan";
import type { LoanFormData } from "@/lib/types/loan";

const baseFormData: LoanFormData = {
  name: "Auto Loan",
  lender: "Bank",
  debt_type: "auto_loan",
  original_balance: 30000,
  current_balance: 17500,
  annual_interest_rate: 5.5,
  regular_payment: 450,
  payment_frequency: "monthly",
  start_date: "2024-01-01",
  first_payment_date: "2024-02-01",
  term_months: 72,
  due_day: 15,
  notes: null,
};

describe("loan update payload", () => {
  it("persists a manual current balance correction on both balance fields", () => {
    const { balanceCorrection, submittedCurrentBalance, updatePayload } =
      buildLoanUpdatePayload({
        formData: baseFormData,
        storedCurrentBalance: 18000,
        existingStatus: "active",
      });

    expect(balanceCorrection).toBe(true);
    expect(submittedCurrentBalance).toBe(17500);
    expect(updatePayload.original_balance).toBe(30000);
    expect(updatePayload.current_balance).toBe(17500);
    expect(updatePayload.opening_balance).toBe(17500);
    expect(updatePayload.status).toBe("active");
  });

  it("does not modify balance fields when only metadata changes", () => {
    const { balanceCorrection, updatePayload } = buildLoanUpdatePayload({
      formData: {
        ...baseFormData,
        current_balance: 18000,
        annual_interest_rate: 6.25,
      },
      storedCurrentBalance: 18000,
      existingStatus: "active",
    });

    expect(balanceCorrection).toBe(false);
    expect(updatePayload.current_balance).toBeUndefined();
    expect(updatePayload.opening_balance).toBeUndefined();
    expect(updatePayload.annual_interest_rate).toBe(6.25);
    expect(updatePayload.original_balance).toBe(30000);
  });

  it("detects manual balance corrections from stored values", () => {
    expect(isManualBalanceCorrection(17500, 18000)).toBe(true);
    expect(isManualBalanceCorrection(18000, 18000)).toBe(false);
  });

  it("verifies saved balances after a manual correction", () => {
    expect(() =>
      verifySavedLoanBalances({
        balanceCorrection: true,
        submittedCurrentBalance: 17500,
        savedLoan: {
          original_balance: 30000,
          opening_balance: 17500,
          current_balance: 17500,
        },
      }),
    ).not.toThrow();
  });

  it("throws when saved balances do not match the submitted correction", () => {
    expect(() =>
      verifySavedLoanBalances({
        balanceCorrection: true,
        submittedCurrentBalance: 17500,
        savedLoan: {
          original_balance: 30000,
          opening_balance: 18000,
          current_balance: 18000,
        },
      }),
    ).toThrow(/did not persist/i);
  });
});
