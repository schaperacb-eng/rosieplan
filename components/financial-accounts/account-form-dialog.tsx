"use client";

import {
  financialAccountTypeOptions,
  parseBalanceInput,
} from "@/lib/financial-accounts/utils";
import type {
  FinancialAccountConnectionSource,
  FinancialAccountFormValues,
  FinancialAccountStatus,
  FinancialAccountType,
  MockFinancialAccount,
} from "@/lib/types/financial-account-ui";
import { useState } from "react";

const inputClassName =
  "mt-1.5 w-full rounded-xl border border-sage-200 bg-cream px-4 py-2.5 text-sage-700 outline-none transition-colors focus:border-rosie-400 focus:ring-2 focus:ring-rosie-100";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 disabled:cursor-not-allowed disabled:opacity-60";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50";

const dangerButtonClassName =
  "rounded-full border border-rosie-200 bg-white px-4 py-2 text-sm font-medium text-rosie-600 transition-colors hover:bg-rosie-50";

type AccountFormDialogProps = {
  mode: "add" | "edit";
  account?: MockFinancialAccount;
  onClose: () => void;
  onSubmit: (values: FinancialAccountFormValues) => void;
  onDelete?: () => void;
};

function buildInitialValues(account?: MockFinancialAccount): FinancialAccountFormValues {
  if (!account) {
    return {
      nickname: "",
      institution: "",
      accountType: "checking",
      currentBalance: "0",
      startingBalance: "0",
      connectionSource: "manual",
      status: "active",
    };
  }

  return {
    nickname: account.nickname,
    institution: account.institution,
    accountType: account.accountType,
    currentBalance: String(account.currentBalance),
    startingBalance: String(account.startingBalance),
    connectionSource: account.connectionSource,
    status: account.status,
  };
}

export default function AccountFormDialog({
  mode,
  account,
  onClose,
  onSubmit,
  onDelete,
}: AccountFormDialogProps) {
  const [form, setForm] = useState(() => buildInitialValues(account));
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!form.nickname.trim()) {
      setError("Enter an account nickname.");
      return;
    }

    if (!form.institution.trim()) {
      setError("Enter an institution or label (e.g. Manual for cash).");
      return;
    }

    const currentBalance = parseBalanceInput(form.currentBalance);
    if (Number.isNaN(currentBalance)) {
      setError("Enter a valid current balance.");
      return;
    }

    const startingBalance = parseBalanceInput(form.startingBalance);
    if (Number.isNaN(startingBalance)) {
      setError("Enter a valid starting balance.");
      return;
    }

    onSubmit({
      nickname: form.nickname.trim(),
      institution: form.institution.trim(),
      accountType: form.accountType,
      currentBalance: form.currentBalance.trim(),
      startingBalance: form.startingBalance.trim(),
      connectionSource: form.connectionSource,
      status: form.status,
    });
  };

  const handleDelete = () => {
    if (!onDelete) {
      return;
    }

    const confirmed = window.confirm(
      `Delete "${form.nickname.trim() || account?.nickname}"? This cannot be undone.`,
    );
    if (confirmed) {
      onDelete();
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-sage-900/40 p-4 sm:items-center">
      <button type="button" aria-label="Close dialog" className="absolute inset-0" onClick={onClose} />
      <div className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-sage-100 bg-white p-6 shadow-xl">
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 className="text-xl font-semibold text-sage-700">
            {mode === "add" ? "Add Account" : "Edit Account"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1 text-sm text-sage-500 transition-colors hover:bg-sage-50"
          >
            Close
          </button>
        </div>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <label className="block text-sm font-medium text-sage-700">
            Account nickname
            <input
              required
              value={form.nickname}
              onChange={(event) => setForm({ ...form, nickname: event.target.value })}
              className={inputClassName}
              placeholder="Everyday checking"
            />
          </label>

          <label className="block text-sm font-medium text-sage-700">
            Institution
            <input
              required
              value={form.institution}
              onChange={(event) => setForm({ ...form, institution: event.target.value })}
              className={inputClassName}
              placeholder="Bank or Manual"
            />
          </label>

          <label className="block text-sm font-medium text-sage-700">
            Account type
            <select
              value={form.accountType}
              onChange={(event) =>
                setForm({
                  ...form,
                  accountType: event.target.value as FinancialAccountType,
                })
              }
              className={inputClassName}
            >
              {financialAccountTypeOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-sage-700">
              Current balance
              <input
                type="number"
                step="0.01"
                inputMode="decimal"
                required
                value={form.currentBalance}
                onChange={(event) => setForm({ ...form, currentBalance: event.target.value })}
                className={inputClassName}
              />
            </label>

            <label className="block text-sm font-medium text-sage-700">
              Starting balance
              <input
                type="number"
                step="0.01"
                inputMode="decimal"
                required
                value={form.startingBalance}
                onChange={(event) => setForm({ ...form, startingBalance: event.target.value })}
                className={inputClassName}
              />
            </label>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-sage-700">Connection</legend>
            <div className="flex flex-wrap gap-4 text-sm text-sage-700">
              {(
                [
                  { value: "manual", label: "Manual" },
                  { value: "connected", label: "Connected" },
                ] as const
              ).map((option) => (
                <label key={option.value} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="connectionSource"
                    checked={form.connectionSource === option.value}
                    onChange={() =>
                      setForm({
                        ...form,
                        connectionSource: option.value as FinancialAccountConnectionSource,
                      })
                    }
                    className="h-4 w-4 border-sage-300 text-rosie-500 focus:ring-rosie-200"
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-sage-700">Visibility</legend>
            <div className="flex flex-wrap gap-4 text-sm text-sage-700">
              {(
                [
                  { value: "active", label: "Active" },
                  { value: "archived", label: "Archived" },
                ] as const
              ).map((option) => (
                <label key={option.value} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="accountStatus"
                    checked={form.status === option.value}
                    onChange={() =>
                      setForm({
                        ...form,
                        status: option.value as FinancialAccountStatus,
                      })
                    }
                    className="h-4 w-4 border-sage-300 text-rosie-500 focus:ring-rosie-200"
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>

          {mode === "edit" && (
            <div className="rounded-xl border border-dashed border-sage-200 bg-cream/40 px-4 py-3">
              <p className="text-sm font-medium text-sage-700">Bank linking</p>
              <p className="mt-1 text-xs text-sage-600">
                Plaid connection will be available in a later release.
              </p>
              <button
                type="button"
                disabled
                className={`${secondaryButtonClassName} mt-3 cursor-not-allowed opacity-50`}
              >
                Connect Bank
              </button>
            </div>
          )}

          {error && (
            <p className="rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-600">{error}</p>
          )}

          <div className="flex flex-col gap-3 border-t border-sage-100 pt-4">
            {mode === "edit" && onDelete && (
              <button type="button" onClick={handleDelete} className={dangerButtonClassName}>
                Delete account
              </button>
            )}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={onClose} className={secondaryButtonClassName}>
                Cancel
              </button>
              <button type="submit" className={primaryButtonClassName}>
                {mode === "add" ? "Add Account" : "Save changes"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
