import { describe, expect, it } from "vitest";
import { buildAssetLoanContext } from "@/lib/assets/queries";
import {
  buildAssetSummary,
  calculateDebtToAssetMetrics,
  calculateDebtToAssetRatioPercent,
  formatDebtToAssetRatio,
} from "@/lib/assets/debt-ratios";
import type { Asset, AssetLoanLink, LinkedLoan } from "@/lib/types/asset";

function makeAsset(
  id: string,
  currentValue: number,
  status: Asset["status"] = "active",
): Asset {
  return {
    id,
    user_id: "user-1",
    name: id,
    asset_type: "home",
    current_value: currentValue,
    purchase_price: null,
    purchase_date: null,
    status,
    notes: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function makeLoan(
  id: string,
  currentBalance: number,
  status = "active",
): LinkedLoan {
  return {
    id,
    name: id,
    lender: null,
    debt_type: "other",
    current_balance: currentBalance,
    status,
    annual_interest_rate: 6,
    regular_payment: 500,
    payment_frequency: "monthly",
    first_payment_date: "2026-01-01",
    due_day: 1,
    planned_extra_payment: 0,
  };
}

function makeLink(assetId: string, loanId: string): AssetLoanLink {
  return {
    id: `link-${assetId}-${loanId}`,
    user_id: "user-1",
    asset_id: assetId,
    loan_id: loanId,
    created_at: "2026-01-01T00:00:00Z",
  };
}

describe("debt-to-asset ratios", () => {
  it("calculates 40.0% when assets total $400,000 and debt totals $160,000", () => {
    const assets = [makeAsset("asset-1", 400000)];
    const loans = [makeLoan("loan-1", 160000)];
    const context = buildAssetLoanContext({ assetLoans: [], loans });
    const metrics = calculateDebtToAssetMetrics(assets, context);

    expect(metrics.totalAssetValue).toBe(400000);
    expect(metrics.totalDebt).toBe(160000);
    expect(metrics.totalEquity).toBe(240000);
    expect(metrics.overallDebtToAssetRatio).toBe(40);
    expect(formatDebtToAssetRatio(metrics.overallDebtToAssetRatio)).toBe("40.0%");
  });

  it('returns "Not available" when total asset value is zero', () => {
    const assets = [makeAsset("asset-1", 0)];
    const loans = [makeLoan("loan-1", 50000)];
    const context = buildAssetLoanContext({ assetLoans: [], loans });
    const metrics = calculateDebtToAssetMetrics(assets, context);

    expect(metrics.overallDebtToAssetRatio).toBeNull();
    expect(formatDebtToAssetRatio(metrics.overallDebtToAssetRatio)).toBe("Not available");
    expect(calculateDebtToAssetRatioPercent(50000, 0)).toBeNull();
  });

  it("counts a loan linked to two assets only once in secured debt", () => {
    const assets = [makeAsset("asset-1", 250000), makeAsset("asset-2", 150000)];
    const loan = makeLoan("loan-1", 100000);
    const context = buildAssetLoanContext({
      assetLoans: [makeLink("asset-1", "loan-1"), makeLink("asset-2", "loan-1")],
      loans: [loan],
    });

    const metrics = calculateDebtToAssetMetrics(assets, context);

    expect(metrics.securedDebt).toBe(100000);
    expect(metrics.securedAssetValue).toBe(400000);
    expect(metrics.securedDebtToAssetRatio).toBe(25);
  });

  it("counts two loans linked to one asset once for the asset and sums both loan balances", () => {
    const assets = [makeAsset("asset-1", 300000)];
    const loans = [makeLoan("loan-1", 80000), makeLoan("loan-2", 20000)];
    const context = buildAssetLoanContext({
      assetLoans: [makeLink("asset-1", "loan-1"), makeLink("asset-1", "loan-2")],
      loans,
    });

    const metrics = calculateDebtToAssetMetrics(assets, context);

    expect(metrics.securedDebt).toBe(100000);
    expect(metrics.securedAssetValue).toBe(300000);
    expect(Number(metrics.securedDebtToAssetRatio?.toFixed(1))).toBe(33.3);
  });

  it("excludes inactive assets and non-active loans", () => {
    const assets = [
      makeAsset("asset-active", 200000, "active"),
      makeAsset("asset-sold", 100000, "sold"),
    ];
    const loans = [
      makeLoan("loan-active", 50000, "active"),
      makeLoan("loan-paid", 25000, "paid_off"),
    ];
    const context = buildAssetLoanContext({
      assetLoans: [
        makeLink("asset-active", "loan-active"),
        makeLink("asset-active", "loan-paid"),
        makeLink("asset-sold", "loan-active"),
      ],
      loans,
    });

    const metrics = calculateDebtToAssetMetrics(assets, context);

    expect(metrics.totalAssetValue).toBe(200000);
    expect(metrics.totalDebt).toBe(50000);
    expect(metrics.securedDebt).toBe(50000);
    expect(metrics.securedAssetValue).toBe(200000);
  });

  it("updates the overall ratio when a loan current balance changes", () => {
    const assets = [makeAsset("asset-1", 400000)];
    const loans = [makeLoan("loan-1", 160000)];
    const context = buildAssetLoanContext({ assetLoans: [], loans });

    const before = calculateDebtToAssetMetrics(assets, context);
    loans[0].current_balance = 120000;
    const after = calculateDebtToAssetMetrics(assets, context);

    expect(before.overallDebtToAssetRatio).toBe(40);
    expect(after.overallDebtToAssetRatio).toBe(30);
  });

  it("updates the overall ratio when an asset current value changes", () => {
    const assets = [makeAsset("asset-1", 400000)];
    const loans = [makeLoan("loan-1", 160000)];
    const context = buildAssetLoanContext({ assetLoans: [], loans });

    const before = calculateDebtToAssetMetrics(assets, context);
    assets[0].current_value = 320000;
    const after = calculateDebtToAssetMetrics(assets, context);

    expect(before.overallDebtToAssetRatio).toBe(40);
    expect(after.overallDebtToAssetRatio).toBe(50);
  });

  it("builds a reusable asset summary with debt ratio fields", () => {
    const assets = [makeAsset("asset-1", 400000)];
    const loans = [makeLoan("loan-1", 160000)];
    const context = buildAssetLoanContext({ assetLoans: [], loans });
    const summary = buildAssetSummary(assets, context);

    expect(summary.totalDebt).toBe(160000);
    expect(summary.totalEquity).toBe(240000);
    expect(summary.overallDebtToAssetRatio).toBe(40);
    expect(summary.netWorth).toBe(240000);
  });
});
