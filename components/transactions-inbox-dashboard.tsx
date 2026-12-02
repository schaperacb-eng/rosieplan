"use client";

import TransactionInboxList from "@/components/transactions-inbox/transaction-inbox-list";
import TransactionReviewModal from "@/components/transactions-inbox/transaction-review-modal";
import TransactionsInboxEmptyState from "@/components/transactions-inbox/transactions-inbox-empty-state";
import { useTransactionsInbox } from "@/lib/transactions-inbox/inbox-context";
import { filterTransactionsByTab } from "@/lib/transactions-inbox/utils";
import type {
  MockInboxTransaction,
  TransactionInboxTab,
} from "@/lib/types/transaction-inbox-ui";
import { useMemo, useState } from "react";

const tabs: { id: TransactionInboxTab; label: string }[] = [
  { id: "needs_review", label: "Needs Review" },
  { id: "reviewed", label: "Reviewed" },
  { id: "transfers", label: "Transfers" },
  { id: "excluded", label: "Excluded" },
  { id: "all", label: "All" },
];

export default function TransactionsInboxDashboard() {
  const { transactions, needsReviewCount, tabCounts } = useTransactionsInbox();
  const [activeTab, setActiveTab] = useState<TransactionInboxTab>("needs_review");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [reviewing, setReviewing] = useState<MockInboxTransaction | null>(null);

  const filtered = useMemo(
    () => filterTransactionsByTab(transactions, activeTab),
    [transactions, activeTab],
  );

  const toggleSelect = (transactionId: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(transactionId)) {
        next.delete(transactionId);
      } else {
        next.add(transactionId);
      }
      return next;
    });
  };

  const showInboxClear =
    activeTab === "needs_review" && needsReviewCount === 0 && filtered.length === 0;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-rosie-500">Inbox</p>
        <h1 className="mt-1 text-3xl font-bold text-sage-700">Activity Review</h1>
        <p className="mt-2 max-w-2xl text-sage-600">
          Review and organize new account activity.
        </p>
        <p className="mt-3 text-sm font-medium text-sage-700">
          {needsReviewCount === 0 ? (
            "No activities need review."
          ) : (
            <>
              <span className="text-rosie-600">{needsReviewCount}</span> activit
              {needsReviewCount === 1 ? "y" : "ies"} need review
            </>
          )}
        </p>
      </div>

      <div
        className="flex flex-wrap gap-2"
        role="tablist"
        aria-label="Activity filters"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          const count = tabCounts[tab.id];

          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-full px-4 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rosie-400 ${
                isActive
                  ? "bg-rosie-100 text-rosie-600"
                  : "border border-sage-200 bg-white text-sage-600 hover:bg-sage-50"
              }`}
            >
              {tab.label}
              <span className="ml-1.5 tabular-nums text-xs opacity-80">({count})</span>
            </button>
          );
        })}
      </div>

      {showInboxClear ? (
        <TransactionsInboxEmptyState variant="inbox_clear" />
      ) : filtered.length === 0 ? (
        <TransactionsInboxEmptyState variant="tab_empty" />
      ) : (
        <>
          <div className="hidden gap-4 px-3 text-xs font-medium uppercase tracking-wide text-sage-500 sm:grid sm:grid-cols-[auto_1fr_9rem_5rem_6rem_7rem_6rem_5rem] sm:items-center">
            <span className="w-4" aria-hidden />
            <span>Activity</span>
            <span>Account</span>
            <span>Date</span>
            <span className="text-right">Amount</span>
            <span>Category</span>
            <span>Status</span>
            <span className="text-right">Actions</span>
          </div>
          <TransactionInboxList
            transactions={filtered}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            onReview={setReviewing}
          />
        </>
      )}

      {reviewing && (
        <TransactionReviewModal
          key={reviewing.id}
          transaction={reviewing}
          onClose={() => setReviewing(null)}
        />
      )}
    </div>
  );
}
