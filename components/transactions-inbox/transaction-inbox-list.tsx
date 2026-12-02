"use client";

import {
  formatInboxAmount,
  formatInboxDate,
  getReviewStatusLabel,
} from "@/lib/transactions-inbox/utils";
import type { MockInboxTransaction } from "@/lib/types/transaction-inbox-ui";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-3 py-1 text-xs font-medium text-sage-700 transition-colors hover:bg-sage-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rosie-400";

type TransactionInboxListProps = {
  transactions: MockInboxTransaction[];
  selectedIds: Set<string>;
  onToggleSelect: (transactionId: string) => void;
  onReview: (transaction: MockInboxTransaction) => void;
};

export default function TransactionInboxList({
  transactions,
  selectedIds,
  onToggleSelect,
  onReview,
}: TransactionInboxListProps) {
  if (transactions.length === 0) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-sage-100 bg-white shadow-sm">
      <ul className="divide-y divide-sage-100">
        {transactions.map((transaction) => {
          const displayCategory =
            transaction.assignedCategory ?? transaction.suggestedCategory;
          const isExpense = transaction.amount > 0;

          return (
            <li
              key={transaction.id}
              className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center sm:gap-4 sm:py-2"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                <input
                  type="checkbox"
                  checked={selectedIds.has(transaction.id)}
                  onChange={() => onToggleSelect(transaction.id)}
                  aria-label={`Select ${transaction.merchant}`}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-sage-300 text-rosie-500 focus:ring-rosie-200 sm:mt-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <p className="font-medium text-sage-800">{transaction.merchant}</p>
                    <p className="text-xs text-sage-500 sm:hidden">
                      {transaction.accountName} · {formatInboxDate(transaction.transactionDate)}
                    </p>
                  </div>
                  <p className="truncate text-xs text-sage-500 sm:max-w-[12rem]">
                    <span className="hidden sm:inline">{transaction.accountName}</span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:contents">
                <span className="hidden text-sage-600 sm:block sm:w-36 sm:shrink-0 sm:truncate">
                  {transaction.accountName}
                </span>
                <span className="hidden tabular-nums text-sage-600 sm:block sm:w-20 sm:shrink-0">
                  {formatInboxDate(transaction.transactionDate)}
                </span>
                <span
                  className={`text-right font-medium tabular-nums sm:w-24 sm:shrink-0 sm:text-right ${
                    isExpense ? "text-sage-800" : "text-emerald-700"
                  }`}
                >
                  {formatInboxAmount(transaction.amount)}
                </span>
                <span className="truncate text-sage-600 sm:w-28 sm:shrink-0">
                  {displayCategory}
                </span>
                <span className="text-xs text-sage-500 sm:w-24 sm:shrink-0">
                  {getReviewStatusLabel(transaction.reviewStatus)}
                  {transaction.postingStatus === "pending" ? " · Pending" : ""}
                </span>
              </div>

              <div className="flex justify-end sm:w-20 sm:shrink-0">
                <button
                  type="button"
                  onClick={() => onReview(transaction)}
                  className={secondaryButtonClassName}
                >
                        Review activity
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
