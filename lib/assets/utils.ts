import type {
  Asset,
  AssetLoanContext,
  AssetStatus,
  AssetType,
  AssetWithEquity,
  LinkedLoan,
} from "@/lib/types/asset";
import { linkedLoansFromContext } from "@/lib/assets/queries";
import { getDebtTypeLabel } from "@/lib/loans/utils";

import { buildAssetSummary } from "@/lib/assets/debt-ratios";
export {
  buildAssetSummary,
  calculateDebtToAssetMetrics,
  calculateDebtToAssetRatioPercent,
  calculateSecuredTotals,
  formatDebtToAssetRatio,
  getLeverageInterpretation,
  sumActiveAssetValues,
  sumActiveLoanBalances,
} from "@/lib/assets/debt-ratios";
export {
  buildNetWorthSummary,
  buildNetWorthSummaryFromRows,
  loadNetWorthSummaryForUser,
  NET_WORTH_ASSET_SELECT,
  NET_WORTH_LOAN_SELECT,
} from "@/lib/assets/net-worth";
export type { DebtToAssetMetrics } from "@/lib/assets/debt-ratios";

export const assetTypeOptions: { value: AssetType; label: string }[] = [
  { value: "home", label: "Home" },
  { value: "vehicle", label: "Vehicle" },
  { value: "camper_rv", label: "Camper or RV" },
  { value: "land", label: "Land" },
  { value: "rental_property", label: "Rental Property" },
  { value: "business_asset", label: "Business Asset" },
  { value: "equipment", label: "Equipment" },
  { value: "savings_investment", label: "Savings or Investment" },
  { value: "other", label: "Other" },
];

export const assetStatusOptions: { value: AssetStatus; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "sold", label: "Sold" },
  { value: "archived", label: "Archived" },
];

const legacyAssetTypeLabels: Record<string, string> = {
  retirement: "Retirement",
  bank_account: "Bank Account",
  investment: "Investment",
  business: "Business",
  personal_property: "Personal Property",
};

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

export function formatDate(date: string | null): string {
  if (!date) {
    return "—";
  }

  const dateKey = date.split("T")[0];
  const [year, month, day] = dateKey.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function getAssetTypeLabel(assetType: string): string {
  return (
    assetTypeOptions.find((option) => option.value === assetType)?.label ??
    legacyAssetTypeLabels[assetType] ??
    assetType.replace(/_/g, " ")
  );
}

export function getAssetStatusLabel(status: AssetStatus): string {
  return (
    assetStatusOptions.find((option) => option.value === status)?.label ?? status
  );
}

export function sumActiveLinkedLoanBalances(linkedLoans: LinkedLoan[]): number {
  return linkedLoans
    .filter((loan) => loan.status === "active")
    .reduce((sum, loan) => sum + Number(loan.current_balance ?? 0), 0);
}

export function calculateAssetEquity(
  asset: Pick<Asset, "current_value">,
  linkedLoans: LinkedLoan[],
): number {
  return Number(asset.current_value) - sumActiveLinkedLoanBalances(linkedLoans);
}

export function buildAssetsWithEquity(
  assets: Asset[],
  context: AssetLoanContext,
): AssetWithEquity[] {
  return assets.map((asset) => {
    const linkedLoans = linkedLoansFromContext(asset.id, context);
    const linkedLoanBalance = sumActiveLinkedLoanBalances(linkedLoans);

    return {
      ...asset,
      linkedLoans,
      linkedLoansCount: linkedLoans.length,
      linkedLoanBalance,
      equity: Number(asset.current_value) - linkedLoanBalance,
    };
  });
}

export function calculateNetWorth(
  assets: Asset[],
  context: AssetLoanContext,
): number {
  return buildAssetSummary(assets, context).netWorth;
}

export function formatLoanOptionLabel(loan: LinkedLoan): string {
  const lender = loan.lender?.trim();
  const balance = formatCurrency(Number(loan.current_balance ?? 0));
  const parts = [loan.name, getDebtTypeLabel(loan.debt_type), lender, balance].filter(Boolean);
  return parts.join(" — ");
}
