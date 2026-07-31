import { describe, expect, it } from "vitest";
import { buildAssetLoanContext } from "@/lib/assets/queries";
import {
  buildAssetSummary,
  buildAssetsWithEquity,
  calculateAssetEquity,
  sumActiveLinkedLoanBalances,
} from "@/lib/assets/utils";
import type { Asset, AssetLoanLink, LinkedLoan } from "@/lib/types/asset";

const home: Asset = {
  id: "asset-home",
  user_id: "user-1",
  name: "Home",
  asset_type: "home",
  current_value: 225000,
  purchase_price: 200000,
  purchase_date: "2020-01-01",
  status: "active",
  notes: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const mortgage: LinkedLoan = {
  id: "loan-mortgage",
  name: "Mortgage",
  lender: "Bank",
  debt_type: "mortgage",
  current_balance: 117500,
  status: "active",
  annual_interest_rate: 6,
  regular_payment: 900,
  payment_frequency: "monthly",
  first_payment_date: "2026-02-01",
  due_day: 1,
  planned_extra_payment: 0,
};

const heloc: LinkedLoan = {
  id: "loan-heloc",
  name: "HELOC",
  lender: "Credit Union",
  debt_type: "heloc",
  current_balance: 28000,
  status: "active",
  annual_interest_rate: 8,
  regular_payment: 250,
  payment_frequency: "monthly",
  first_payment_date: "2026-02-01",
  due_day: 1,
  planned_extra_payment: 0,
};

const carLoan: LinkedLoan = {
  id: "loan-car",
  name: "Auto Loan",
  lender: "Dealer",
  debt_type: "auto_loan",
  current_balance: 12000,
  status: "active",
  annual_interest_rate: 5,
  regular_payment: 350,
  payment_frequency: "monthly",
  first_payment_date: "2026-02-01",
  due_day: 1,
  planned_extra_payment: 0,
};

function buildContext(links: AssetLoanLink[], loans: LinkedLoan[]) {
  return buildAssetLoanContext({ assetLoans: links, loans });
}

describe("asset loan relationships", () => {
  it("calculates equity with no linked loans", () => {
    const context = buildContext([], []);
    const [assetWithEquity] = buildAssetsWithEquity([home], context);

    expect(assetWithEquity.linkedLoansCount).toBe(0);
    expect(assetWithEquity.linkedLoanBalance).toBe(0);
    expect(assetWithEquity.equity).toBe(225000);
  });

  it("calculates equity with one linked loan", () => {
    const context = buildContext(
      [
        {
          id: "link-1",
          user_id: "user-1",
          asset_id: home.id,
          loan_id: mortgage.id,
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
      [mortgage],
    );
    const [assetWithEquity] = buildAssetsWithEquity([home], context);

    expect(assetWithEquity.linkedLoansCount).toBe(1);
    expect(assetWithEquity.linkedLoanBalance).toBe(117500);
    expect(assetWithEquity.equity).toBe(107500);
  });

  it("calculates equity with multiple linked loans", () => {
    const context = buildContext(
      [
        {
          id: "link-1",
          user_id: "user-1",
          asset_id: home.id,
          loan_id: mortgage.id,
          created_at: "2026-01-01T00:00:00Z",
        },
        {
          id: "link-2",
          user_id: "user-1",
          asset_id: home.id,
          loan_id: heloc.id,
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
      [mortgage, heloc],
    );

    expect(sumActiveLinkedLoanBalances([mortgage, heloc])).toBe(145500);
    expect(calculateAssetEquity(home, [mortgage, heloc])).toBe(79500);

    const [assetWithEquity] = buildAssetsWithEquity([home], context);
    expect(assetWithEquity.linkedLoansCount).toBe(2);
    expect(assetWithEquity.linkedLoanBalance).toBe(145500);
    expect(assetWithEquity.equity).toBe(79500);
  });

  it("ignores archived linked loans in equity", () => {
    const archivedHeloc = { ...heloc, status: "archived" };
    expect(calculateAssetEquity(home, [mortgage, archivedHeloc])).toBe(107500);
  });

  it("does not double-count debt in net worth", () => {
    const vehicle: Asset = {
      ...home,
      id: "asset-car",
      name: "Vehicle",
      asset_type: "vehicle",
      current_value: 30000,
    };

    const context = buildContext(
      [
        {
          id: "link-1",
          user_id: "user-1",
          asset_id: home.id,
          loan_id: mortgage.id,
          created_at: "2026-01-01T00:00:00Z",
        },
        {
          id: "link-2",
          user_id: "user-1",
          asset_id: home.id,
          loan_id: heloc.id,
          created_at: "2026-01-01T00:00:00Z",
        },
        {
          id: "link-3",
          user_id: "user-1",
          asset_id: vehicle.id,
          loan_id: carLoan.id,
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
      [mortgage, heloc, carLoan],
    );

    const summary = buildAssetSummary([home, vehicle], context);

    expect(summary.totalAssetValue).toBe(255000);
    expect(summary.debtSecuredByAssets).toBe(157500);
    expect(summary.totalAssetEquity).toBe(97500);
    expect(summary.netWorth).toBe(97500);
  });
});
