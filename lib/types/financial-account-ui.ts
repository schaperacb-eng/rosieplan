/** UI model aligned with future `financial_accounts` schema (mock-only for now). */

export type FinancialAccountType =
  | "checking"
  | "savings"
  | "credit_card"
  | "cash"
  | "investment";

export type FinancialAccountStatus = "active" | "archived";

export type FinancialAccountConnectionSource = "connected" | "manual";

export type MockFinancialAccount = {
  id: string;
  nickname: string;
  institution: string;
  accountType: FinancialAccountType;
  currentBalance: number;
  startingBalance: number;
  connectionSource: FinancialAccountConnectionSource;
  lastSyncedAt: string | null;
  status: FinancialAccountStatus;
};

export type FinancialAccountFormValues = {
  nickname: string;
  institution: string;
  accountType: FinancialAccountType;
  currentBalance: string;
  startingBalance: string;
  connectionSource: FinancialAccountConnectionSource;
  status: FinancialAccountStatus;
};

export type FinancialAccountStatusBadge = "connected" | "manual" | "archived";
