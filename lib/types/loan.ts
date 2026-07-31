export type PaymentFrequency = "monthly" | "biweekly" | "weekly";

export type LoanStatus = "active" | "paid_off" | "archived";

export type LoanPaymentType =
  | "regular_payment"
  | "extra_principal"
  | "principal_and_interest"
  | "manual_split";

export type LoanPaymentSource =
  | "budget"
  | "manual"
  | "adjustment"
  | "opening_history";

export type LoanAdjustmentType =
  | "increase_balance"
  | "decrease_balance"
  | "correction";

export type LoanType =
  | "mortgage"
  | "vehicle"
  | "camper_rv"
  | "personal_loan"
  | "student_loan"
  | "business_loan"
  | "credit_line"
  | "other";

export type DebtType =
  | "mortgage"
  | "auto_loan"
  | "personal_loan"
  | "student_loan"
  | "credit_card"
  | "heloc"
  | "line_of_credit"
  | "medical"
  | "tax_debt"
  | "other";

export type Loan = {
  id: string;
  user_id: string;
  asset_id: string | null;
  name: string;
  debt_type: DebtType;
  loan_type: string;
  lender: string | null;
  original_balance: number;
  current_balance: number;
  opening_balance: number;
  annual_interest_rate: number;
  regular_payment: number;
  payment_frequency: PaymentFrequency;
  start_date: string | null;
  first_payment_date: string | null;
  term_months: number | null;
  due_day: number | null;
  status: LoanStatus;
  planned_extra_payment: number;
  notes: string | null;
  balance_as_of_date: string | null;
  interest_rate: number | null;
  monthly_payment: number | null;
  payoff_date: string | null;
  next_payment_date: string | null;
  created_at: string;
  updated_at: string;
};

export type LoanPayment = {
  id: string;
  user_id: string;
  loan_id: string;
  budget_item_id: string | null;
  payment_date: string;
  total_payment: number;
  principal_amount: number;
  interest_amount: number;
  extra_principal: number;
  beginning_balance: number;
  ending_balance: number;
  payment_number: number | null;
  source: LoanPaymentSource;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type LoanAdjustment = {
  id: string;
  user_id: string;
  loan_id: string;
  adjustment_date: string;
  adjustment_amount: number;
  adjustment_type: LoanAdjustmentType;
  description: string | null;
  created_at: string;
};

export type LoanFormData = {
  name: string;
  lender: string | null;
  debt_type: DebtType;
  original_balance: number;
  current_balance: number;
  annual_interest_rate: number;
  regular_payment: number;
  payment_frequency: PaymentFrequency;
  start_date: string | null;
  first_payment_date: string | null;
  term_months: number | null;
  due_day: number | null;
  notes: string | null;
};

export type PaymentSplit = {
  totalPayment: number;
  interestAmount: number;
  principalAmount: number;
  extraPrincipal: number;
  beginningBalance: number;
  endingBalance: number;
  warning: string | null;
};

export type AmortizationRow = {
  paymentNumber: number;
  dueDate: string;
  beginningBalance: number;
  payment: number;
  principal: number;
  interest: number;
  extraPrincipal: number;
  endingBalance: number;
};

export type LoanProgress = {
  percentPaidOff: number;
  amountPaidOff: number;
  currentBalance: number;
  originalBalance: number;
};

export type DebtSnapshot = {
  totalDebt: number;
  totalRegularPayments: number;
  weightedAverageInterestRate: number;
  debtFreeDate: string | null;
  debtReductionThisYear: number | null;
  debtReductionMessage: string | null;
};

export type ExtraPaymentPlannerResult = {
  currentPayoffDate: string | null;
  newPayoffDate: string | null;
  timeSavedMonths: number;
  currentRemainingInterest: number;
  newRemainingInterest: number;
  interestSaved: number;
  paymentsSaved: number;
};

export type LoanPaymentHistoryTotals = {
  totalPayments: number;
  totalPrincipal: number;
  totalInterest: number;
  totalExtraPrincipal: number;
};

export type LoanPaymentBudgetLink = {
  budgetItemId: string;
  budgetMonth: string;
};
