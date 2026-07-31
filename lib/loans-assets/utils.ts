import type {
  Asset,
  AssetType,
  AssetWithEquity,
  Loan,
  LoanType,
  LoansAssetsSummary,
} from "@/lib/types/loans-assets";

export const assetTypeOptions: { value: AssetType; label: string }[] = [
  { value: "home", label: "Home" },
  { value: "vehicle", label: "Vehicle" },
  { value: "retirement", label: "Retirement" },
  { value: "bank_account", label: "Bank Account" },
  { value: "investment", label: "Investment" },
  { value: "business", label: "Business" },
  { value: "personal_property", label: "Personal Property" },
  { value: "other", label: "Other" },
];

export const loanTypeOptions: { value: LoanType; label: string }[] = [
  { value: "mortgage", label: "Mortgage" },
  { value: "auto_loan", label: "Auto Loan" },
  { value: "camper_rv_loan", label: "Camper or RV Loan" },
  { value: "personal_loan", label: "Personal Loan" },
  { value: "student_loan", label: "Student Loan" },
  { value: "medical_debt", label: "Medical Debt" },
  { value: "credit_card", label: "Credit Card" },
  { value: "business_loan", label: "Business Loan" },
  { value: "other", label: "Other" },
];

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

export function formatInterestRate(rate: number | null): string {
  if (rate === null || rate === undefined) {
    return "—";
  }

  return `${Number(rate).toFixed(2)}%`;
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

export function getAssetTypeLabel(assetType: AssetType): string {
  return (
    assetTypeOptions.find((option) => option.value === assetType)?.label ??
    assetType
  );
}

export function getLoanTypeLabel(loanType: LoanType): string {
  return (
    loanTypeOptions.find((option) => option.value === loanType)?.label ??
    loanType
  );
}

export function getLinkedLoanBalance(assetId: string, loans: Loan[]): number {
  return loans
    .filter((loan) => loan.asset_id === assetId)
    .reduce((sum, loan) => sum + Number(loan.current_balance), 0);
}

export function calculateAssetEquity(asset: Asset, loans: Loan[]): number {
  const linkedLoanBalance = getLinkedLoanBalance(asset.id, loans);
  return Number(asset.current_value) - linkedLoanBalance;
}

export function buildAssetsWithEquity(
  assets: Asset[],
  loans: Loan[],
): AssetWithEquity[] {
  return assets.map((asset) => {
    const linkedLoanBalance = getLinkedLoanBalance(asset.id, loans);
    return {
      ...asset,
      linkedLoanBalance,
      equity: Number(asset.current_value) - linkedLoanBalance,
    };
  });
}

export function buildLoansAssetsSummary(
  assets: Asset[],
  loans: Loan[],
): LoansAssetsSummary {
  const totalAssetValue = assets.reduce(
    (sum, asset) => sum + Number(asset.current_value),
    0,
  );
  const totalLoanBalance = loans.reduce(
    (sum, loan) => sum + Number(loan.current_balance),
    0,
  );
  const totalMonthlyPayments = loans.reduce(
    (sum, loan) => sum + Number(loan.monthly_payment ?? 0),
    0,
  );

  return {
    totalAssetValue,
    totalLoanBalance,
    totalMonthlyPayments,
    estimatedNetWorth: totalAssetValue - totalLoanBalance,
  };
}

export function getAssetName(
  assetId: string | null,
  assets: Asset[],
): string {
  if (!assetId) {
    return "—";
  }

  return assets.find((asset) => asset.id === assetId)?.name ?? "—";
}
