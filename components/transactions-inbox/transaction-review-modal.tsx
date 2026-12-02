"use client";

import {
  mockAccountOptions,
  mockCategoryOptions,
  walmartSplitTemplate,
} from "@/lib/transactions-inbox/mock-data";
import { createSplitLineId } from "@/lib/transactions-inbox/inbox-context";
import { useTransactionsInbox } from "@/lib/transactions-inbox/inbox-context";
import {
  formatInboxAmount,
  formatInboxDate,
  splitRemainingAmount,
} from "@/lib/transactions-inbox/utils";
import type { MockInboxTransaction, MockSplitLine } from "@/lib/types/transaction-inbox-ui";
import { useMemo, useState } from "react";

const inputClassName =
  "mt-1 w-full rounded-xl border border-sage-200 bg-cream px-3 py-2 text-sm text-sage-700 outline-none focus:border-rosie-400 focus:ring-2 focus:ring-rosie-100";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rosie-400 disabled:cursor-not-allowed disabled:opacity-60";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rosie-400";

const dangerButtonClassName =
  "rounded-full border border-rosie-200 bg-white px-4 py-2 text-sm font-medium text-rosie-600 transition-colors hover:bg-rosie-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rosie-400";

type ReviewPanel = "main" | "change_category" | "split" | "match" | "transfer";

type TransactionReviewModalProps = {
  transaction: MockInboxTransaction;
  onClose: () => void;
};

function buildWalmartSplitLines(): MockSplitLine[] {
  return walmartSplitTemplate.map((line) => ({
    id: createSplitLineId(),
    category: line.category,
    amount: line.amount,
  }));
}

export default function TransactionReviewModal({
  transaction,
  onClose,
}: TransactionReviewModalProps) {
  const {
    approveCategory,
    assignCategory,
    excludeTransaction,
    markAsTransfer,
    matchBudgetItem,
    applySplit,
    matchCandidates,
  } = useTransactionsInbox();

  const [panel, setPanel] = useState<ReviewPanel>("main");
  const [selectedCategory, setSelectedCategory] = useState(transaction.suggestedCategory);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [splitLines, setSplitLines] = useState<MockSplitLine[]>(() =>
    transaction.id === "tx-walmart" ? buildWalmartSplitLines() : [
      { id: createSplitLineId(), category: transaction.suggestedCategory, amount: String(transaction.amount) },
    ],
  );
  const [splitError, setSplitError] = useState<string | null>(null);
  const [transferConfirmed, setTransferConfirmed] = useState(false);
  const [transferDestination, setTransferDestination] = useState("");

  const remaining = useMemo(
    () => splitRemainingAmount(transaction.amount, splitLines),
    [transaction.amount, splitLines],
  );

  const handleApprove = () => {
    approveCategory(transaction.id);
    onClose();
  };

  const handleExclude = () => {
    excludeTransaction(transaction.id);
    onClose();
  };

  const handleSaveCategory = () => {
    assignCategory(transaction.id, selectedCategory);
    onClose();
  };

  const handleConfirmMatch = () => {
    if (!selectedMatchId) {
      return;
    }

    matchBudgetItem(transaction.id, selectedMatchId);
    onClose();
  };

  const handleSaveSplit = () => {
    setSplitError(null);
    const ok = applySplit(transaction.id, splitLines);
    if (!ok) {
      setSplitError("Split amounts must total the transaction amount.");
      return;
    }

    onClose();
  };

  const handleSaveTransfer = () => {
    markAsTransfer(transaction.id, {
      confirmed: transferConfirmed,
      destinationAccount: transferDestination,
    });
    onClose();
  };

  const addSplitLine = () => {
    setSplitLines((current) => [
      ...current,
      { id: createSplitLineId(), category: "Groceries", amount: "" },
    ]);
  };

  const removeSplitLine = (lineId: string) => {
    setSplitLines((current) => current.filter((line) => line.id !== lineId));
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-sage-900/40 p-4 sm:items-center">
      <button
        type="button"
        aria-label="Close review"
        className="absolute inset-0"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="transaction-review-title"
        className="relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-sage-100 bg-white shadow-xl"
      >
        <div className="border-b border-sage-100 px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="transaction-review-title" className="text-lg font-semibold text-sage-800">
                {panel === "main" ? "Review activity" : panel.replace("_", " ")}
              </h2>
              <p className="mt-0.5 text-sm text-sage-600">{transaction.merchant}</p>
            </div>
            <button type="button" onClick={onClose} className="text-sm text-sage-500 hover:text-sage-700">
              Close
            </button>
          </div>
        </div>

        <div className="overflow-y-auto px-5 py-4">
          {panel === "main" && (
            <div className="space-y-4">
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-sage-500">Merchant</dt>
                  <dd className="font-medium text-sage-800">{transaction.merchant}</dd>
                </div>
                <div>
                  <dt className="text-sage-500">Amount</dt>
                  <dd className="font-semibold tabular-nums text-sage-800">
                    {formatInboxAmount(transaction.amount)}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-sage-500">Original description</dt>
                  <dd className="text-sage-700">{transaction.originalDescription}</dd>
                </div>
                <div>
                  <dt className="text-sage-500">Account</dt>
                  <dd className="text-sage-800">{transaction.accountName}</dd>
                </div>
                <div>
                  <dt className="text-sage-500">Date</dt>
                  <dd className="text-sage-800">{formatInboxDate(transaction.transactionDate)}</dd>
                </div>
                <div>
                  <dt className="text-sage-500">Status</dt>
                  <dd className="capitalize text-sage-800">{transaction.postingStatus}</dd>
                </div>
                <div>
                  <dt className="text-sage-500">Suggested category</dt>
                  <dd className="text-sage-800">{transaction.suggestedCategory}</dd>
                </div>
              </dl>

              <div className="flex flex-col gap-2 pt-2">
                <button type="button" onClick={handleApprove} className={primaryButtonClassName}>
                  Approve Category
                </button>
                <button
                  type="button"
                  onClick={() => setPanel("change_category")}
                  className={secondaryButtonClassName}
                >
                  Change Category
                </button>
                <button type="button" onClick={() => setPanel("split")} className={secondaryButtonClassName}>
                  Split Transaction
                </button>
                <button type="button" onClick={() => setPanel("match")} className={secondaryButtonClassName}>
                  Match Existing
                </button>
                <button type="button" onClick={() => setPanel("transfer")} className={secondaryButtonClassName}>
                  Mark as Transfer
                </button>
                <button type="button" onClick={handleExclude} className={dangerButtonClassName}>
                  Exclude
                </button>
              </div>
            </div>
          )}

          {panel === "change_category" && (
            <div className="space-y-4">
              <label className="block text-sm font-medium text-sage-700">
                Category
                <select
                  value={selectedCategory}
                  onChange={(event) => setSelectedCategory(event.target.value)}
                  className={inputClassName}
                >
                  {mockCategoryOptions.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setPanel("main")} className={secondaryButtonClassName}>
                  Back
                </button>
                <button type="button" onClick={handleSaveCategory} className={primaryButtonClassName}>
                  Save category
                </button>
              </div>
            </div>
          )}

          {panel === "split" && (
            <div className="space-y-4">
              <p className="text-sm text-sage-600">
                Divide {formatInboxAmount(transaction.amount)} across categories. Remaining:{" "}
                <span className="font-medium tabular-nums text-sage-800">
                  {formatInboxAmount(remaining)}
                </span>
              </p>
              <ul className="space-y-3">
                {splitLines.map((line) => (
                  <li key={line.id} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <label className="flex-1 text-sm font-medium text-sage-700">
                      Category
                      <select
                        value={line.category}
                        onChange={(event) =>
                          setSplitLines((current) =>
                            current.map((entry) =>
                              entry.id === line.id
                                ? { ...entry, category: event.target.value }
                                : entry,
                            ),
                          )
                        }
                        className={inputClassName}
                      >
                        {mockCategoryOptions.map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="w-full text-sm font-medium text-sage-700 sm:w-28">
                      Amount
                      <input
                        type="number"
                        step="0.01"
                        inputMode="decimal"
                        value={line.amount}
                        onChange={(event) =>
                          setSplitLines((current) =>
                            current.map((entry) =>
                              entry.id === line.id
                                ? { ...entry, amount: event.target.value }
                                : entry,
                            ),
                          )
                        }
                        className={inputClassName}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => removeSplitLine(line.id)}
                      disabled={splitLines.length <= 1}
                      className={`${secondaryButtonClassName} sm:mb-0.5 disabled:opacity-40`}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={addSplitLine} className={secondaryButtonClassName}>
                Add split
              </button>
              {splitError && (
                <p className="rounded-xl bg-rosie-50 px-3 py-2 text-sm text-rosie-600">{splitError}</p>
              )}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setPanel("main")} className={secondaryButtonClassName}>
                  Back
                </button>
                <button type="button" onClick={handleSaveSplit} className={primaryButtonClassName}>
                  Save split
                </button>
              </div>
            </div>
          )}

          {panel === "match" && (
            <div className="space-y-4">
              <p className="text-sm text-sage-600">Select a budget item that matches this activity.</p>
              <ul className="space-y-2">
                {matchCandidates.map((candidate) => (
                  <li key={candidate.id}>
                    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-sage-100 px-3 py-3 hover:bg-cream/40">
                      <input
                        type="radio"
                        name="matchCandidate"
                        checked={selectedMatchId === candidate.id}
                        onChange={() => setSelectedMatchId(candidate.id)}
                        className="mt-1 h-4 w-4 border-sage-300 text-rosie-500 focus:ring-rosie-200"
                      />
                      <span className="text-sm">
                        <span className="font-medium text-sage-800">{candidate.label}</span>
                        <span className="mt-0.5 block text-sage-600">
                          {candidate.category} · {formatInboxAmount(candidate.amount)} ·{" "}
                          {formatInboxDate(candidate.date)}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setPanel("main")} className={secondaryButtonClassName}>
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleConfirmMatch}
                  disabled={!selectedMatchId}
                  className={primaryButtonClassName}
                >
                  Confirm match
                </button>
              </div>
            </div>
          )}

          {panel === "transfer" && (
            <div className="space-y-4">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-sage-700">
                <input
                  type="checkbox"
                  checked={transferConfirmed}
                  onChange={(event) => setTransferConfirmed(event.target.checked)}
                  className="h-4 w-4 rounded border-sage-300 text-rosie-500 focus:ring-rosie-200"
                />
                Confirmed transfer (both sides accounted for)
              </label>
              <p className="text-xs text-sage-600">
                Leave unchecked for an unmatched transfer you will reconcile later.
              </p>
              <label className="block text-sm font-medium text-sage-700">
                Destination account (optional)
                <select
                  value={transferDestination}
                  onChange={(event) => setTransferDestination(event.target.value)}
                  className={inputClassName}
                >
                  <option value="">Not specified</option>
                  {mockAccountOptions.map((account) => (
                    <option key={account} value={account}>
                      {account}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setPanel("main")} className={secondaryButtonClassName}>
                  Back
                </button>
                <button type="button" onClick={handleSaveTransfer} className={primaryButtonClassName}>
                  Save as transfer
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
