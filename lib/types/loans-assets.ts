export type AssetType =
  | "home"
  | "vehicle"
  | "retirement"
  | "bank_account"
  | "investment"
  | "business"
  | "personal_property"
  | "other";

export type LoanType =
  | "mortgage"
  | "auto_loan"
  | "camper_rv_loan"
  | "personal_loan"
  | "student_loan"
  | "medical_debt"
  | "credit_card"
  | "business_loan"
  | "other";

export type Asset = {
  id: string;
  user_id: string;
  name: string;
  asset_type: AssetType;
  current_value: number;
  purchase_price: number | null;
  purchase_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type Loan = {
  id: string;
  user_id: string;
  asset_id: string | null;
  name: string;
  loan_type: LoanType;
  lender: string | null;
  original_balance: number;
  current_balance: number;
  interest_rate: number | null;
  monthly_payment: number | null;
  start_date: string | null;
  payoff_date: string | null;
  next_payment_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type AssetFormData = {
  name: string;
  asset_type: AssetType;
  current_value: number;
  purchase_price: number | null;
  purchase_date: string | null;
  notes: string | null;
};

export type LoanFormData = {
  name: string;
  loan_type: LoanType;
  asset_id: string | null;
  lender: string | null;
  original_balance: number;
  current_balance: number;
  interest_rate: number | null;
  monthly_payment: number | null;
  start_date: string | null;
  payoff_date: string | null;
  next_payment_date: string | null;
  notes: string | null;
};

export type LoansAssetsSummary = {
  totalAssetValue: number;
  totalLoanBalance: number;
  totalMonthlyPayments: number;
  estimatedNetWorth: number;
};

export type AssetWithEquity = Asset & {
  equity: number;
  linkedLoanBalance: number;
};
