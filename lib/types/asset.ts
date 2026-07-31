export type AssetType =
  | "home"
  | "vehicle"
  | "camper_rv"
  | "land"
  | "rental_property"
  | "business_asset"
  | "equipment"
  | "savings_investment"
  | "other";

export type AssetStatus = "active" | "sold" | "archived";

export type Asset = {
  id: string;
  user_id: string;
  name: string;
  asset_type: AssetType | string;
  current_value: number;
  purchase_price: number | null;
  purchase_date: string | null;
  status: AssetStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type AssetLoanLink = {
  id: string;
  user_id: string;
  asset_id: string;
  loan_id: string;
  created_at: string;
};

export type AssetFormData = {
  name: string;
  asset_type: AssetType;
  current_value: number;
  purchase_price: number | null;
  purchase_date: string | null;
  loan_ids: string[];
  status: AssetStatus;
  notes: string | null;
};

export type LinkedLoan = {
  id: string;
  name: string;
  lender: string | null;
  debt_type: string;
  current_balance: number;
  status: string;
  annual_interest_rate: number;
  regular_payment: number;
  payment_frequency: string;
  first_payment_date: string | null;
  due_day: number | null;
  planned_extra_payment: number;
  balance_as_of_date?: string | null;
};

export type LinkedAsset = {
  id: string;
  name: string;
  asset_type: string;
  status: AssetStatus;
};

export type AssetSummary = {
  totalAssetValue: number;
  totalDebt: number;
  totalEquity: number;
  overallDebtToAssetRatio: number | null;
  securedAssetValue: number;
  securedDebt: number;
  securedEquity: number;
  securedDebtToAssetRatio: number | null;
  debtSecuredByAssets: number;
  totalAssetEquity: number;
  netWorth: number;
};

export type AssetWithEquity = Asset & {
  linkedLoans: LinkedLoan[];
  linkedLoansCount: number;
  linkedLoanBalance: number;
  equity: number;
};

export type AssetLoanContext = {
  assetLoans: AssetLoanLink[];
  loansById: Map<string, LinkedLoan>;
  assetsById: Map<string, LinkedAsset>;
  loanIdsByAssetId: Map<string, string[]>;
  assetIdsByLoanId: Map<string, string[]>;
};
