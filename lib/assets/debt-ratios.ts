import type { Asset, AssetLoanContext, AssetSummary } from "@/lib/types/asset";

export type DebtToAssetMetrics = {
  totalAssetValue: number;
  totalDebt: number;
  totalEquity: number;
  overallDebtToAssetRatio: number | null;
  securedAssetValue: number;
  securedDebt: number;
  securedEquity: number;
  securedDebtToAssetRatio: number | null;
};

export function sumActiveAssetValues(
  assets: Pick<Asset, "status" | "current_value">[],
): number {
  return assets
    .filter((asset) => asset.status === "active")
    .reduce((sum, asset) => sum + Number(asset.current_value ?? 0), 0);
}

export function sumActiveLoanBalances(
  loans: Iterable<{ status: string; current_balance: number }>,
): number {
  let total = 0;

  for (const loan of loans) {
    if (loan.status === "active") {
      total += Number(loan.current_balance ?? 0);
    }
  }

  return total;
}

export function calculateDebtToAssetRatioPercent(
  debt: number,
  assetValue: number,
): number | null {
  if (assetValue <= 0) {
    return null;
  }

  const ratio = (debt / assetValue) * 100;

  if (!Number.isFinite(ratio)) {
    return null;
  }

  return Math.round(ratio * 10) / 10;
}

export function formatDebtToAssetRatio(ratio: number | null): string {
  if (ratio === null) {
    return "Not available";
  }

  return `${ratio.toFixed(1)}%`;
}

export function getLeverageInterpretation(ratio: number | null): string | null {
  if (ratio === null) {
    return null;
  }

  if (ratio < 30) {
    return "Lower leverage";
  }

  if (ratio <= 60) {
    return "Moderate leverage";
  }

  return "Higher leverage";
}

export function calculateSecuredTotals(
  assets: Asset[],
  context: AssetLoanContext,
): Pick<
  DebtToAssetMetrics,
  "securedAssetValue" | "securedDebt" | "securedEquity"
> {
  const activeAssetsById = new Map(
    assets
      .filter((asset) => asset.status === "active")
      .map((asset) => [asset.id, asset]),
  );

  const securedLoanIds = new Set<string>();
  const securedAssetIds = new Set<string>();

  for (const link of context.assetLoans) {
    if (!activeAssetsById.has(link.asset_id)) {
      continue;
    }

    const loan = context.loansById.get(link.loan_id);
    if (!loan || loan.status !== "active") {
      continue;
    }

    securedLoanIds.add(link.loan_id);
    securedAssetIds.add(link.asset_id);
  }

  let securedDebt = 0;
  for (const loanId of securedLoanIds) {
    const loan = context.loansById.get(loanId);
    if (loan) {
      securedDebt += Number(loan.current_balance ?? 0);
    }
  }

  let securedAssetValue = 0;
  for (const assetId of securedAssetIds) {
    const asset = activeAssetsById.get(assetId);
    if (asset) {
      securedAssetValue += Number(asset.current_value ?? 0);
    }
  }

  return {
    securedAssetValue,
    securedDebt,
    securedEquity: securedAssetValue - securedDebt,
  };
}

export function calculateDebtToAssetMetrics(
  assets: Asset[],
  context: AssetLoanContext,
): DebtToAssetMetrics {
  const totalAssetValue = sumActiveAssetValues(assets);
  const totalDebt = sumActiveLoanBalances(context.loansById.values());
  const totalEquity = totalAssetValue - totalDebt;
  const securedTotals = calculateSecuredTotals(assets, context);

  return {
    totalAssetValue,
    totalDebt,
    totalEquity,
    overallDebtToAssetRatio: calculateDebtToAssetRatioPercent(
      totalDebt,
      totalAssetValue,
    ),
    ...securedTotals,
    securedDebtToAssetRatio: calculateDebtToAssetRatioPercent(
      securedTotals.securedDebt,
      securedTotals.securedAssetValue,
    ),
  };
}

export function buildAssetSummary(
  assets: Asset[],
  context: AssetLoanContext,
): AssetSummary {
  const metrics = calculateDebtToAssetMetrics(assets, context);
  const activeAssets = assets.filter((asset) => asset.status === "active");

  let totalAssetEquity = 0;
  for (const asset of activeAssets) {
    const linkedLoanIds = context.loanIdsByAssetId.get(asset.id) ?? [];
    const linkedLoanBalance = linkedLoanIds.reduce((sum, loanId) => {
      const loan = context.loansById.get(loanId);
      if (!loan || loan.status !== "active") {
        return sum;
      }
      return sum + Number(loan.current_balance ?? 0);
    }, 0);

    totalAssetEquity += Number(asset.current_value) - linkedLoanBalance;
  }

  return {
    totalAssetValue: metrics.totalAssetValue,
    totalDebt: metrics.totalDebt,
    totalEquity: metrics.totalEquity,
    overallDebtToAssetRatio: metrics.overallDebtToAssetRatio,
    securedAssetValue: metrics.securedAssetValue,
    securedDebt: metrics.securedDebt,
    securedEquity: metrics.securedEquity,
    securedDebtToAssetRatio: metrics.securedDebtToAssetRatio,
    debtSecuredByAssets: metrics.securedDebt,
    totalAssetEquity,
    netWorth: metrics.totalEquity,
  };
}
