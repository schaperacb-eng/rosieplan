"use client";

import {
  createSavingsAccount,
  deleteSavingsAccount,
  updateSavingsAccount,
} from "@/app/dashboard/savings/actions";
import {
  buildSavingsAccountSummary,
  buildSavingsPageSummary,
  formatCurrency,
  formatTransactionDate,
} from "@/lib/savings/utils";
import type { BudgetItem } from "@/lib/types/budget";
import type {
  SavingsAccount,
  SavingsAccountFormData,
  SavingsAccountSummary,
} from "@/lib/types/savings";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

const inputClassName =
  "mt-1.5 w-full rounded-xl border border-sage-200 bg-cream px-4 py-2.5 text-sage-700 outline-none transition-colors focus:border-rosie-400 focus:ring-2 focus:ring-rosie-100";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50 disabled:cursor-not-allowed disabled:opacity-60";

const dangerButtonClassName =
  "rounded-full border border-rosie-200 bg-white px-4 py-2 text-sm font-medium text-rosie-600 transition-colors hover:bg-rosie-50 disabled:cursor-not-allowed disabled:opacity-60";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 disabled:cursor-not-allowed disabled:opacity-60";

type SavingsDashboardProps = {
  accounts: SavingsAccount[];
  transferItems: BudgetItem[];
  userEmail: string;
};

type ModalMode =
  | { kind: "closed" }
  | { kind: "add-account" }
  | { kind: "edit-account"; account: SavingsAccount };

export default function SavingsDashboard({
  accounts,
  transferItems,
  userEmail,
}: SavingsDashboardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalMode>({ kind: "closed" });

  const pageSummary = useMemo(
    () => buildSavingsPageSummary(accounts, transferItems),
    [accounts, transferItems],
  );

  const accountSummaries = useMemo(
    () =>
      accounts.map((account) =>
        buildSavingsAccountSummary(account, transferItems),
      ),
    [accounts, transferItems],
  );

  const runAction = (
    action: () => Promise<{ error?: string }>,
    onSuccess?: () => void,
  ) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.error) {
        setError(result.error);
      } else {
        onSuccess?.();
        setModal({ kind: "closed" });
        router.refresh();
      }
    });
  };

  const handleDeleteAccount = (account: SavingsAccount) => {
    const confirmed = window.confirm(
      `Delete "${account.name}"? This cannot be undone.`,
    );
    if (!confirmed) {
      return;
    }
    runAction(() => deleteSavingsAccount(account.id));
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-rosie-500">Savings tracking</p>
          <h1 className="mt-1 text-3xl font-bold text-sage-700">Savings</h1>
          <p className="mt-2 text-sage-600">
            Signed in as{" "}
            <span className="font-medium text-sage-700">{userEmail}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModal({ kind: "add-account" })}
          className={primaryButtonClassName}
        >
          Add savings account
        </button>
      </div>

      {error && (
        <p className="rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-600">
          {error}
        </p>
      )}

      <SummaryCards summary={pageSummary} />

      {accounts.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-sage-200 bg-white p-8 text-center shadow-sm">
          <h2 className="text-lg font-semibold text-sage-700">No savings accounts yet</h2>
          <p className="mt-2 text-sage-600">
            Add your first savings account to start tracking transfers from your
            monthly ledger.
          </p>
        </section>
      ) : (
        <div className="space-y-6">
          {accountSummaries.map((summary) => (
            <AccountSection
              key={summary.account.id}
              summary={summary}
              isPending={isPending}
              onEdit={() =>
                setModal({ kind: "edit-account", account: summary.account })
              }
              onDelete={() => handleDeleteAccount(summary.account)}
            />
          ))}
        </div>
      )}

      {modal.kind !== "closed" && (
        <SavingsAccountModal
          mode={modal}
          transferItems={transferItems}
          isPending={isPending}
          onClose={() => setModal({ kind: "closed" })}
          onSubmit={(formData) => {
            if (modal.kind === "add-account") {
              runAction(() => createSavingsAccount(formData));
              return;
            }

            runAction(() => updateSavingsAccount(modal.account.id, formData));
          }}
        />
      )}
    </div>
  );
}

function SummaryCards({
  summary,
}: {
  summary: ReturnType<typeof buildSavingsPageSummary>;
}) {
  const cards = [
    { label: "Current Savings Balance", value: summary.currentSavingsBalance },
    { label: "Projected Savings Balance", value: summary.projectedSavingsBalance },
    { label: "Cleared Transfers In", value: summary.clearedTransfersIn },
    { label: "Cleared Transfers Out", value: summary.clearedTransfersOut },
    { label: "Upcoming Transfers In", value: summary.upcomingTransfersIn },
    { label: "Upcoming Transfers Out", value: summary.upcomingTransfersOut },
  ];

  return (
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map((card) => (
        <div
          key={card.label}
          className="rounded-2xl border border-sage-100 bg-white p-5 shadow-sm"
        >
          <p className="text-sm font-medium text-sage-600">{card.label}</p>
          <p
            className={`mt-2 text-2xl font-bold ${
              card.value < 0 ? "text-rosie-600" : "text-sage-700"
            }`}
          >
            {formatCurrency(card.value)}
          </p>
        </div>
      ))}
    </section>
  );
}

function AccountSection({
  summary,
  isPending,
  onEdit,
  onDelete,
}: {
  summary: SavingsAccountSummary;
  isPending: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <section className="rounded-2xl border border-sage-100 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-sage-100 px-6 py-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-sage-700">
            {summary.account.name}
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <AccountStat label="Starting balance" value={summary.startingBalance} />
            <AccountStat label="Transfers in" value={summary.clearedTransfersIn} />
            <AccountStat label="Transfers out" value={summary.clearedTransfersOut} />
            <AccountStat
              label="Current calculated balance"
              value={summary.currentBalance}
            />
            <AccountStat
              label="Projected balance"
              value={summary.projectedBalance}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isPending}
            onClick={onEdit}
            className={secondaryButtonClassName}
          >
            Edit
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={onDelete}
            className={dangerButtonClassName}
          >
            Delete
          </button>
        </div>
      </div>

      <div className="px-6 py-5">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-sage-600">
          Savings activity
        </h3>
        {summary.activityRows.length === 0 ? (
          <p className="mt-3 text-sm text-sage-600">
            No transfers recorded for this account yet.
          </p>
        ) : (
          <div className="mt-4 max-h-[min(50vh,28rem)] max-w-full overflow-auto">
            <table className="min-w-[760px] w-full border-separate border-spacing-0 text-left text-sm">
              <thead className="text-sage-600">
                <tr>
                  <th className="sticky top-0 z-10 border-b border-sage-100 bg-cream/95 px-3 py-3 font-medium backdrop-blur-sm">
                    Date
                  </th>
                  <th className="sticky top-0 z-10 border-b border-sage-100 bg-cream/95 px-3 py-3 font-medium backdrop-blur-sm">
                    Description
                  </th>
                  <th className="sticky top-0 z-10 border-b border-sage-100 bg-cream/95 px-3 py-3 text-right font-medium backdrop-blur-sm">
                    Transfer In
                  </th>
                  <th className="sticky top-0 z-10 border-b border-sage-100 bg-cream/95 px-3 py-3 text-right font-medium backdrop-blur-sm">
                    Transfer Out
                  </th>
                  <th className="sticky top-0 z-10 border-b border-sage-100 bg-cream/95 px-3 py-3 text-center font-medium backdrop-blur-sm">
                    Cleared
                  </th>
                  <th className="sticky top-0 z-10 border-b border-sage-100 bg-cream/95 px-3 py-3 text-right font-medium backdrop-blur-sm">
                    Running Savings Balance
                  </th>
                </tr>
              </thead>
              <tbody>
                {summary.activityRows.map((activityRow, index) => (
                  <tr
                    key={activityRow.item.id}
                    className={index % 2 === 0 ? "bg-white" : "bg-cream/45"}
                  >
                    <td className="border-b border-sage-100 px-3 py-3 whitespace-nowrap">
                      {formatTransactionDate(activityRow.item.transaction_date)}
                    </td>
                    <td className="border-b border-sage-100 px-3 py-3 font-medium text-sage-700">
                      {activityRow.item.name}
                    </td>
                    <td className="border-b border-sage-100 px-3 py-3 text-right text-sage-600">
                      {activityRow.transferIn > 0
                        ? formatCurrency(activityRow.transferIn)
                        : "—"}
                    </td>
                    <td className="border-b border-sage-100 px-3 py-3 text-right text-sage-600">
                      {activityRow.transferOut > 0
                        ? formatCurrency(activityRow.transferOut)
                        : "—"}
                    </td>
                    <td className="border-b border-sage-100 px-3 py-3 text-center">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                          activityRow.cleared
                            ? "bg-sage-100 text-sage-700"
                            : "bg-rosie-50 text-rosie-600"
                        }`}
                      >
                        {activityRow.cleared ? "Cleared" : "Upcoming"}
                      </span>
                    </td>
                    <td className="border-b border-sage-100 px-3 py-3 text-right font-medium text-sage-700">
                      {formatCurrency(activityRow.runningBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

function AccountStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-sage-100 bg-cream/50 px-4 py-3">
      <p className="text-xs font-medium text-sage-600">{label}</p>
      <p
        className={`mt-1 text-base font-semibold ${
          value < 0 ? "text-rosie-600" : "text-sage-700"
        }`}
      >
        {formatCurrency(value)}
      </p>
    </div>
  );
}

function SavingsAccountModal({
  mode,
  transferItems,
  isPending,
  onClose,
  onSubmit,
}: {
  mode: Exclude<ModalMode, { kind: "closed" }>;
  transferItems: BudgetItem[];
  isPending: boolean;
  onClose: () => void;
  onSubmit: (formData: SavingsAccountFormData) => void;
}) {
  const account = mode.kind === "edit-account" ? mode.account : null;
  const calculatedBalance =
    account === null
      ? null
      : buildSavingsAccountSummary(account, transferItems).currentBalance;
  const [name, setName] = useState(account?.name ?? "");
  const [beginningBalance, setBeginningBalance] = useState(
    account ? String(account.beginning_balance) : "",
  );
  const [currentBalance, setCurrentBalance] = useState(
    account ? String(account.current_balance) : "",
  );

  const title =
    mode.kind === "add-account" ? "Add savings account" : "Edit savings account";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-sage-900/40 px-4 py-8">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-lg rounded-2xl border border-sage-100 bg-white p-6 shadow-xl"
      >
        <h2 className="text-xl font-semibold text-sage-700">{title}</h2>
        <form
          className="mt-5 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const parsedBeginning = Number(beginningBalance);
            const parsedCurrent = Number(currentBalance);
            onSubmit({
              name,
              beginning_balance: parsedBeginning,
              current_balance:
                mode.kind === "add-account" ? parsedBeginning : parsedCurrent,
            });
          }}
        >
          <div>
            <label htmlFor="savings-account-name" className="block text-sm font-medium text-sage-700">
              Account name
            </label>
            <input
              id="savings-account-name"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={inputClassName}
            />
          </div>
          <div>
            <label
              htmlFor="savings-beginning-balance"
              className="block text-sm font-medium text-sage-700"
            >
              Starting balance
            </label>
            <input
              id="savings-beginning-balance"
              type="number"
              min="0"
              step="0.01"
              required
              value={beginningBalance}
              onChange={(event) => {
                setBeginningBalance(event.target.value);
                if (mode.kind === "add-account") {
                  setCurrentBalance(event.target.value);
                }
              }}
              className={inputClassName}
            />
          </div>
          {mode.kind === "edit-account" && (
            <div>
              <label
                htmlFor="savings-current-balance"
                className="block text-sm font-medium text-sage-700"
              >
                Current balance
              </label>
              <input
                id="savings-current-balance"
                type="number"
                min="0"
                step="0.01"
                required
                value={currentBalance}
                onChange={(event) => setCurrentBalance(event.target.value)}
                className={inputClassName}
              />
              <p className="mt-2 text-xs text-sage-600">
                Calculated balance from cleared transfers:{" "}
                {formatCurrency(calculatedBalance ?? 0)}
              </p>
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className={secondaryButtonClassName}>
              Cancel
            </button>
            <button type="submit" disabled={isPending} className={primaryButtonClassName}>
              {isPending ? "Saving..." : mode.kind === "add-account" ? "Add account" : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
