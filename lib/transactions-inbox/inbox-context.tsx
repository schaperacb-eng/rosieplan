"use client";

import {
  initialMockInboxTransactions,
  mockBudgetMatchCandidates,
} from "@/lib/transactions-inbox/mock-data";
import {
  amountsMatchTransactionTotal,
  countNeedsReview,
  createSplitLineId,
  getTabCounts,
} from "@/lib/transactions-inbox/utils";
import type {
  MockBudgetMatchCandidate,
  MockInboxTransaction,
  MockSplitLine,
  MockTransferMeta,
  TransactionInboxTab,
} from "@/lib/types/transaction-inbox-ui";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type TransactionsInboxContextValue = {
  transactions: MockInboxTransaction[];
  needsReviewCount: number;
  tabCounts: Record<TransactionInboxTab, number>;
  matchCandidates: MockBudgetMatchCandidate[];
  approveCategory: (transactionId: string) => void;
  assignCategory: (transactionId: string, category: string) => void;
  excludeTransaction: (transactionId: string) => void;
  markAsTransfer: (transactionId: string, transferMeta: MockTransferMeta) => void;
  matchBudgetItem: (transactionId: string, candidateId: string) => void;
  applySplit: (transactionId: string, lines: MockSplitLine[]) => boolean;
  updateTransaction: (
    transactionId: string,
    patch: Partial<MockInboxTransaction>,
  ) => void;
};

const TransactionsInboxContext = createContext<TransactionsInboxContextValue | null>(
  null,
);

export function TransactionsInboxProvider({
  children,
  initialTransactions,
}: {
  children: ReactNode;
  initialTransactions?: MockInboxTransaction[];
}) {
  const [transactions, setTransactions] = useState<MockInboxTransaction[]>(
    initialTransactions ?? initialMockInboxTransactions,
  );

  const needsReviewCount = useMemo(() => countNeedsReview(transactions), [transactions]);
  const tabCounts = useMemo(() => getTabCounts(transactions), [transactions]);

  const updateTransaction = useCallback(
    (transactionId: string, patch: Partial<MockInboxTransaction>) => {
      setTransactions((current) =>
        current.map((transaction) =>
          transaction.id === transactionId ? { ...transaction, ...patch } : transaction,
        ),
      );
    },
    [],
  );

  const markReviewed = useCallback(
    (transactionId: string, patch: Partial<MockInboxTransaction> = {}) => {
      updateTransaction(transactionId, {
        reviewStatus: "reviewed",
        ...patch,
      });
    },
    [updateTransaction],
  );

  const approveCategory = useCallback(
    (transactionId: string) => {
      setTransactions((current) =>
        current.map((transaction) => {
          if (transaction.id !== transactionId) {
            return transaction;
          }

          return {
            ...transaction,
            reviewStatus: "reviewed",
            assignedCategory: transaction.suggestedCategory,
          };
        }),
      );
    },
    [],
  );

  const assignCategory = useCallback(
    (transactionId: string, category: string) => {
      markReviewed(transactionId, { assignedCategory: category });
    },
    [markReviewed],
  );

  const excludeTransaction = useCallback(
    (transactionId: string) => {
      updateTransaction(transactionId, { reviewStatus: "excluded" });
    },
    [updateTransaction],
  );

  const markAsTransfer = useCallback(
    (transactionId: string, transferMeta: MockTransferMeta) => {
      updateTransaction(transactionId, {
        reviewStatus: "transfer",
        assignedCategory: "Transfer",
        transferMeta,
      });
    },
    [updateTransaction],
  );

  const matchBudgetItem = useCallback(
    (transactionId: string, candidateId: string) => {
      const candidate = mockBudgetMatchCandidates.find((entry) => entry.id === candidateId);

      markReviewed(transactionId, {
        assignedCategory: candidate?.category ?? null,
        matchedBudgetItemLabel: candidate?.label ?? null,
      });
    },
    [markReviewed],
  );

  const applySplit = useCallback(
    (transactionId: string, lines: MockSplitLine[]): boolean => {
      const transaction = transactions.find((entry) => entry.id === transactionId);
      if (!transaction || !amountsMatchTransactionTotal(transaction.amount, lines)) {
        return false;
      }

      markReviewed(transactionId, {
        splitLines: lines,
        assignedCategory: "Split",
      });
      return true;
    },
    [markReviewed, transactions],
  );

  const value = useMemo(
    (): TransactionsInboxContextValue => ({
      transactions,
      needsReviewCount,
      tabCounts,
      matchCandidates: mockBudgetMatchCandidates,
      approveCategory,
      assignCategory,
      excludeTransaction,
      markAsTransfer,
      matchBudgetItem,
      applySplit,
      updateTransaction,
    }),
    [
      transactions,
      needsReviewCount,
      tabCounts,
      approveCategory,
      assignCategory,
      excludeTransaction,
      markAsTransfer,
      matchBudgetItem,
      applySplit,
      updateTransaction,
    ],
  );

  return (
    <TransactionsInboxContext.Provider value={value}>
      {children}
    </TransactionsInboxContext.Provider>
  );
}

export function useTransactionsInbox(): TransactionsInboxContextValue {
  const context = useContext(TransactionsInboxContext);
  if (!context) {
    throw new Error("useTransactionsInbox must be used within TransactionsInboxProvider");
  }
  return context;
}

export { createSplitLineId };
