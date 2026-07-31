import { describe, expect, it } from "vitest";
import {
  generateHistoricalAmortizationSchedule,
  generateRemainingPayoffProjection,
  getProjectionStartDate,
  type LoanScheduleFields,
} from "@/lib/loans/calculations";
import { buildLoanUpdatePayload } from "@/lib/loans/update-loan";
import type { LoanFormData } from "@/lib/types/loan";

const importedLoan: LoanScheduleFields = {
  original_balance: 30000,
  current_balance: 18000,
  regular_payment: 450,
  annual_interest_rate: 6,
  payment_frequency: "monthly",
  first_payment_date: "2020-01-15",
  due_day: 15,
  term_months: 72,
  planned_extra_payment: 0,
  balance_as_of_date: "2026-07-29",
};

describe("loan amortization schedules", () => {
  it("uses original balance for historical schedule and current balance for projection", () => {
    const historical = generateHistoricalAmortizationSchedule(importedLoan);
    const projection = generateRemainingPayoffProjection(importedLoan);

    expect(historical[0]?.beginningBalance).toBe(30000);
    expect(historical[0]?.dueDate).toBe("2020-01-15");
    expect(projection[0]?.beginningBalance).toBe(18000);
    expect(projection[0]?.dueDate).toBe(
      getProjectionStartDate({
        balanceAsOfDate: importedLoan.balance_as_of_date,
        firstPaymentDate: importedLoan.first_payment_date,
        frequency: importedLoan.payment_frequency,
        dueDay: importedLoan.due_day,
      }),
    );
  });

  it("changes the remaining projection when current balance changes but keeps historical schedule intact", () => {
    const correctedLoan = {
      ...importedLoan,
      current_balance: 17500,
      balance_as_of_date: "2026-08-01",
    };

    const historicalBefore = generateHistoricalAmortizationSchedule(importedLoan);
    const historicalAfter = generateHistoricalAmortizationSchedule({
      ...correctedLoan,
      original_balance: importedLoan.original_balance,
    });
    const projectionBefore = generateRemainingPayoffProjection(importedLoan);
    const projectionAfter = generateRemainingPayoffProjection(correctedLoan);

    expect(historicalBefore[0]?.beginningBalance).toBe(30000);
    expect(historicalAfter[0]?.beginningBalance).toBe(30000);
    expect(projectionBefore[0]?.beginningBalance).toBe(18000);
    expect(projectionAfter[0]?.beginningBalance).toBe(17500);
    expect(projectionAfter.length).toBeLessThanOrEqual(projectionBefore.length);
  });

  it("changes the historical schedule when original balance changes without touching current balance", () => {
    const editedOriginalLoan = {
      ...importedLoan,
      original_balance: 32000,
    };

    const historical = generateHistoricalAmortizationSchedule(editedOriginalLoan);
    const projection = generateRemainingPayoffProjection(editedOriginalLoan);

    expect(historical[0]?.beginningBalance).toBe(32000);
    expect(projection[0]?.beginningBalance).toBe(18000);
  });

  it("shortens the remaining payoff projection when extra principal is added", () => {
    const withoutExtra = generateRemainingPayoffProjection(importedLoan);
    const withExtra = generateRemainingPayoffProjection(importedLoan, {
      extraPerPeriod: 100,
    });

    expect(withExtra.length).toBeLessThan(withoutExtra.length);
  });

  it("builds a balance correction update without changing original balance metadata", () => {
    const formData: LoanFormData = {
      name: "Auto Loan",
      lender: "Bank",
      debt_type: "auto_loan",
      original_balance: 30000,
      current_balance: 17500,
      annual_interest_rate: 6,
      regular_payment: 450,
      payment_frequency: "monthly",
      start_date: "2020-01-01",
      first_payment_date: "2020-01-15",
      term_months: 72,
      due_day: 15,
      notes: null,
    };

    const { updatePayload } = buildLoanUpdatePayload({
      formData,
      storedCurrentBalance: 18000,
      existingStatus: "active",
    });

    expect(updatePayload.original_balance).toBe(30000);
    expect(updatePayload.current_balance).toBe(17500);
    expect(updatePayload.opening_balance).toBe(17500);
    expect(updatePayload.balance_as_of_date).toBeTruthy();
  });

  it("does not include balance fields when only metadata changes", () => {
    const formData: LoanFormData = {
      name: "Auto Loan",
      lender: "Bank",
      debt_type: "auto_loan",
      original_balance: 35000,
      current_balance: 18000,
      annual_interest_rate: 6,
      regular_payment: 450,
      payment_frequency: "monthly",
      start_date: "2020-01-01",
      first_payment_date: "2020-01-15",
      term_months: 72,
      due_day: 15,
      notes: null,
    };

    const { updatePayload } = buildLoanUpdatePayload({
      formData,
      storedCurrentBalance: 18000,
      existingStatus: "active",
    });

    expect(updatePayload.original_balance).toBe(35000);
    expect(updatePayload.current_balance).toBeUndefined();
    expect(updatePayload.opening_balance).toBeUndefined();
    expect(updatePayload.balance_as_of_date).toBeUndefined();
  });
});
