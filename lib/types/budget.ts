import type { LoanPaymentType } from "@/lib/types/loan";
import type { SavingsDirection } from "@/lib/types/savings";

export type BudgetItemType = "income" | "bill" | "expense" | "savings";

export type Budget = {
  id: string;
  user_id: string;
  month: string;
  beginning_balance: number;
  created_at: string;
};

export type BudgetItem = {
  id: string;
  budget_id: string;
  user_id: string;
  name: string;
  category: string;
  type: BudgetItemType;
  budget_amount: number;
  actual_amount: number | null;
  paid: boolean;
  transaction_date: string | null;
  savings_account_id: string | null;
  savings_direction: string | null;
  loan_id: string | null;
  loan_payment_type: LoanPaymentType | null;
  principal_override: number | null;
  interest_override: number | null;
  extra_principal_amount: number;
  loan_payment_processed: boolean;
  created_at: string;
};

export type BudgetItemFormData = {
  name: string;
  category: string;
  type: BudgetItemType;
  budget_amount: number;
  actual_amount: number | null;
  paid: boolean;
  transaction_date: string | null;
  savings_account_id: string | null;
  savings_direction: SavingsDirection | null;
  loan_id: string | null;
  loan_payment_type: LoanPaymentType | null;
  principal_override: number | null;
  interest_override: number | null;
  extra_principal_amount: number;
};

export type LedgerSummary = {
  beginningBalance: number;
  budgetedIncome: number;
  actualIncome: number;
  budgetedExpenses: number;
  actualExpenses: number;
  currentActualBalance: number;
  projectedEndingBalance: number;
  originalBudgetEndingBalance: number;
  totalBudgetVariance: number;
};

export type LedgerRow = {
  item: BudgetItem;
  difference: number | null;
  isFavorable: boolean | null;
  projectedRunningBalance: number;
  actualRunningBalance: number;
  isHighlighted: boolean;
};

export type CategorySummaryRow = {
  category: string;
  budgetedAmount: number;
  actualAmount: number;
  clearedAmount: number;
  unclearedProjectedAmount: number;
  variance: number;
  isFavorable: boolean;
};

export type CategorySummarySection = {
  rows: CategorySummaryRow[];
  totals: CategorySummaryRow;
};

export type CategorySummary = {
  income: CategorySummarySection;
  expenses: CategorySummarySection;
  net: {
    budgetedNet: number;
    actualNet: number;
    clearedNet: number;
    remainingProjectedNet: number;
  };
};

export type CategoryChartSlice = {
  category: string;
  amount: number;
  percentage: number;
};

export type PrintExpenseCategoryRow = {
  category: string;
  budget: number;
  actual: number;
  difference: number;
  percentUsed: number | null;
  isUnderBudget: boolean;
};

export type PrintSummaryOverview = {
  beginningBalance: number;
  budgetedIncome: number;
  budgetedExpenses: number;
  projectedEndingBalance: number;
  actualIncome: number;
  actualExpenses: number;
  actualEndingBalance: number;
};

export type PrintLoanPaymentRow = {
  loanName: string;
  totalPayment: number;
  principal: number;
  interest: number;
  extraPrincipal: number;
  endingBalance: number;
};

export type PrintSummary = {
  overview: PrintSummaryOverview;
  expenseCategories: PrintExpenseCategoryRow[];
  expenseTotals: PrintExpenseCategoryRow;
  loanPayments: PrintLoanPaymentRow[];
};
