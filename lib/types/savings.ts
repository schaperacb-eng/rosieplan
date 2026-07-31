import type { BudgetItem } from "@/lib/types/budget";

export type SavingsDirection = "to_savings" | "from_savings";

export type SavingsAccount = {
  id: string;
  user_id: string;
  name: string;
  beginning_balance: number;
  current_balance: number;
  created_at: string;
  updated_at: string;
};

export type SavingsAccountFormData = {
  name: string;
  beginning_balance: number;
  current_balance: number;
};

export type SavingsActivityRow = {
  item: BudgetItem;
  transferIn: number;
  transferOut: number;
  cleared: boolean;
  runningBalance: number;
};

export type SavingsAccountSummary = {
  account: SavingsAccount;
  startingBalance: number;
  clearedTransfersIn: number;
  clearedTransfersOut: number;
  upcomingTransfersIn: number;
  upcomingTransfersOut: number;
  currentBalance: number;
  projectedBalance: number;
  activityRows: SavingsActivityRow[];
};

export type SavingsPageSummary = {
  currentSavingsBalance: number;
  projectedSavingsBalance: number;
  clearedTransfersIn: number;
  clearedTransfersOut: number;
  upcomingTransfersIn: number;
  upcomingTransfersOut: number;
};
