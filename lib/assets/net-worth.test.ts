import { describe, expect, it } from "vitest";
import { buildNetWorthSummaryFromRows } from "@/lib/assets/net-worth";
import type { AssetLoanLink } from "@/lib/types/asset";

describe("buildNetWorthSummaryFromRows", () => {
  it("matches Assets tab: active asset values minus active debt balances", () => {
    const assetRows = [
      {
        id: "asset-1",
        user_id: "user-1",
        name: "Portfolio total",
        asset_type: "other",
        current_value: 355_285.85,
        purchase_price: null,
        purchase_date: null,
        status: "active",
        notes: null,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ];

    const loanRows = [
      {
        id: "loan-1",
        name: "Combined debt",
        lender: null,
        debt_type: "other",
        loan_type: "other",
        current_balance: 257_662.43,
        status: "active",
        annual_interest_rate: 0,
        regular_payment: 0,
        payment_frequency: "monthly",
        first_payment_date: null,
        due_day: null,
        planned_extra_payment: 0,
        interest_rate: null,
        monthly_payment: null,
        balance_as_of_date: null,
      },
    ];

    const assetLoans: AssetLoanLink[] = [];

    const summary = buildNetWorthSummaryFromRows({
      assetRows,
      loanRows,
      assetLoans,
    });

    expect(summary.totalAssetValue).toBeCloseTo(355_285.85, 2);
    expect(summary.totalDebt).toBeCloseTo(257_662.43, 2);
    expect(summary.netWorth).toBeCloseTo(97_623.42, 2);
    expect(summary.netWorth).toBeCloseTo(
      summary.totalAssetValue - summary.totalDebt,
      2,
    );
  });

  it("treats missing current_value on asset rows as zero (regression guard)", () => {
    const summary = buildNetWorthSummaryFromRows({
      assetRows: [
        {
          id: "asset-1",
          user_id: "user-1",
          name: "Home",
          asset_type: "home",
          status: "active",
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        },
      ],
      loanRows: [
        {
          id: "loan-1",
          name: "Mortgage",
          current_balance: 257_662.43,
          status: "active",
        },
      ],
      assetLoans: [],
    });

    expect(summary.totalAssetValue).toBe(0);
    expect(summary.netWorth).toBe(-257_662.43);
  });
});
