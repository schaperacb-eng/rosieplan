import { getTodayDateKey } from "@/lib/budget/utils";
import type { BudgetItemType } from "@/lib/types/budget";
import type { LoanPaymentType } from "@/lib/types/loan";
import type { SavingsDirection } from "@/lib/types/savings";

export const budgetInputClassName =
  "mt-1.5 w-full rounded-xl border border-sage-200 bg-cream px-4 py-2.5 text-sage-700 outline-none transition-colors focus:border-rosie-400 focus:ring-2 focus:ring-rosie-100";

export const budgetItemTypes: { value: BudgetItemType; label: string }[] = [
  { value: "bill", label: "Bill" },
  { value: "expense", label: "Expense" },
  { value: "savings", label: "Savings" },
  { value: "income", label: "Income" },
];

export type ItemFormState = {
  name: string;
  category: string;
  budgetAmount: string;
  actualAmount: string;
  type: BudgetItemType;
  cleared: boolean;
  transactionDate: string;
  savingsAccountId: string;
  savingsDirection: SavingsDirection;
  loanId: string;
  loanPaymentType: LoanPaymentType;
  principalOverride: string;
  interestOverride: string;
  extraPrincipalAmount: string;
};

export function createEmptyItemFormState(): ItemFormState {
  return {
    name: "",
    category: "",
    budgetAmount: "",
    actualAmount: "",
    type: "bill",
    cleared: false,
    transactionDate: getTodayDateKey(),
    savingsAccountId: "",
    savingsDirection: "to_savings",
    loanId: "",
    loanPaymentType: "regular_payment",
    principalOverride: "",
    interestOverride: "",
    extraPrincipalAmount: "0",
  };
}
