import { describe, expect, it } from "vitest";
import { recalculateLoanBalance } from "@/lib/loans/calculations";
import { computeLoanBalanceFromHistory } from "@/lib/loans/payment-processing";
import type { Loan, LoanAdjustment, LoanPayment } from "@/lib/types/loan";

function makeLoan(
  overrides: Partial<
    Pick<
      Loan,
      "opening_balance" | "original_balance" | "current_balance" | "balance_as_of_date"
    >
  > = {},
): Pick<Loan, "opening_balance" | "original_balance" | "balance_as_of_date"> {
  return {
    opening_balance: 18000,
    original_balance: 30000,
    balance_as_of_date: "2026-07-29",
    ...overrides,
  };
}

describe("debt balance recalculation baseline", () => {
  it("keeps imported debt with no payment history at the entered balance", () => {
    const loan = makeLoan({
      opening_balance: 18000,
      balance_as_of_date: "2026-07-29",
    });

    expect(computeLoanBalanceFromHistory(loan, [], [])).toBe(18000);
  });

  it("preserves a manual current-balance correction against prior payments", () => {
    const correctedLoan = makeLoan({
      opening_balance: 17400,
      balance_as_of_date: "2026-07-29",
    });

    const priorPayments: Pick<
      LoanPayment,
      "principal_amount" | "extra_principal" | "payment_date"
    >[] = [
      {
        principal_amount: 500,
        extra_principal: 0,
        payment_date: "2026-06-01",
      },
    ];

    expect(computeLoanBalanceFromHistory(correctedLoan, priorPayments, [])).toBe(
      17400,
    );
  });

  it("applies a payment entered after a manual correction", () => {
    const correctedLoan = makeLoan({
      opening_balance: 17400,
      balance_as_of_date: "2026-07-29",
    });

    const payments = [
      {
        principal_amount: 500,
        extra_principal: 0,
        payment_date: "2026-06-01",
      },
      {
        principal_amount: 250,
        extra_principal: 50,
        payment_date: "2026-08-01",
      },
    ];

    expect(computeLoanBalanceFromHistory(correctedLoan, payments, [])).toBe(17100);
  });

  it("applies an adjustment entered after a manual correction", () => {
    const correctedLoan = makeLoan({
      opening_balance: 17400,
      balance_as_of_date: "2026-07-29",
    });

    const adjustments: Pick<
      LoanAdjustment,
      "adjustment_amount" | "adjustment_type" | "adjustment_date"
    >[] = [
      {
        adjustment_amount: 100,
        adjustment_type: "increase_balance",
        adjustment_date: "2026-08-05",
      },
    ];

    expect(computeLoanBalanceFromHistory(correctedLoan, [], adjustments)).toBe(
      17500,
    );
  });

  it("does not change recalculated balance when only original balance metadata changes", () => {
    const sharedPayments = [
      {
        principal_amount: 250,
        extra_principal: 0,
        payment_date: "2026-08-01",
      },
    ];

    expect(
      recalculateLoanBalance({
        openingBalance: 18000,
        originalBalance: 30000,
        balanceAsOfDate: "2026-07-29",
        payments: sharedPayments,
        adjustments: [],
      }),
    ).toBe(17750);

    expect(
      recalculateLoanBalance({
        openingBalance: 18000,
        originalBalance: 35000,
        balanceAsOfDate: "2026-07-29",
        payments: sharedPayments,
        adjustments: [],
      }),
    ).toBe(17750);
  });

  it("falls back when opening_balance is missing on legacy records", () => {
    expect(
      recalculateLoanBalance({
        openingBalance: null,
        originalBalance: 12000,
        balanceAsOfDate: null,
        payments: [
          {
            principal_amount: 500,
            extra_principal: 0,
            payment_date: "2026-02-01",
          },
        ],
        adjustments: [],
      }),
    ).toBe(11500);
  });

  it("matches the same result after reload-style recalculation", () => {
    const loan = makeLoan({
      opening_balance: 17400,
      balance_as_of_date: "2026-07-29",
    });

    const history = {
      payments: [
        {
          principal_amount: 500,
          extra_principal: 0,
          payment_date: "2026-06-01",
        },
        {
          principal_amount: 300,
          extra_principal: 25,
          payment_date: "2026-08-10",
        },
      ],
      adjustments: [
        {
          adjustment_amount: -100,
          adjustment_type: "correction" as const,
          adjustment_date: "2026-07-29",
        },
        {
          adjustment_amount: 50,
          adjustment_type: "increase_balance" as const,
          adjustment_date: "2026-08-15",
        },
      ],
    };

    const firstPass = computeLoanBalanceFromHistory(
      loan,
      history.payments,
      history.adjustments,
    );
    const secondPass = computeLoanBalanceFromHistory(
      loan,
      history.payments,
      history.adjustments,
    );

    expect(firstPass).toBe(17125);
    expect(secondPass).toBe(firstPass);
  });
});
