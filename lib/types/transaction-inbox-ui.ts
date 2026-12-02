/** Mock transaction inbox model (UI-only until bank import wiring). */

export type TransactionReviewStatus =
  | "needs_review"
  | "reviewed"
  | "transfer"
  | "excluded";

export type TransactionPostingStatus = "pending" | "posted";

export type TransactionInboxTab =
  | "needs_review"
  | "reviewed"
  | "transfers"
  | "excluded"
  | "all";

export type MockSplitLine = {
  id: string;
  category: string;
  amount: string;
};

export type MockTransferMeta = {
  confirmed: boolean;
  destinationAccount: string;
};

export type MockInboxTransaction = {
  id: string;
  merchant: string;
  originalDescription: string;
  amount: number;
  accountName: string;
  transactionDate: string;
  postingStatus: TransactionPostingStatus;
  suggestedCategory: string;
  assignedCategory: string | null;
  reviewStatus: TransactionReviewStatus;
  splitLines: MockSplitLine[] | null;
  transferMeta: MockTransferMeta | null;
  matchedBudgetItemLabel: string | null;
};

export type MockBudgetMatchCandidate = {
  id: string;
  label: string;
  category: string;
  amount: number;
  date: string;
};
