"use client";

import AccountFormDialog from "@/components/financial-accounts/account-form-dialog";
import FinancialAccountsTable from "@/components/financial-accounts/financial-accounts-table";
import { initialMockFinancialAccounts } from "@/lib/financial-accounts/mock-data";
import { parseBalanceInput, sortFinancialAccounts } from "@/lib/financial-accounts/utils";
import type {
  FinancialAccountFormValues,
  MockFinancialAccount,
} from "@/lib/types/financial-account-ui";
import { useMemo, useState } from "react";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600";

type DialogMode =
  | { kind: "closed" }
  | { kind: "add" }
  | { kind: "edit"; account: MockFinancialAccount };

function createAccountId(): string {
  return `fa-${crypto.randomUUID()}`;
}

function buildAccountFromForm(
  values: FinancialAccountFormValues,
  existing?: MockFinancialAccount,
): MockFinancialAccount | null {
  const currentBalance = parseBalanceInput(values.currentBalance);
  const startingBalance = parseBalanceInput(values.startingBalance);
  if (Number.isNaN(currentBalance) || Number.isNaN(startingBalance)) {
    return null;
  }

  const now = new Date().toISOString();
  const lastSyncedAt =
    values.connectionSource === "connected"
      ? (existing?.lastSyncedAt ?? now)
      : null;

  return {
    id: existing?.id ?? createAccountId(),
    nickname: values.nickname,
    institution: values.institution,
    accountType: values.accountType,
    currentBalance,
    startingBalance,
    connectionSource: values.connectionSource,
    lastSyncedAt,
    status: values.status,
  };
}

export default function FinancialAccountsDashboard() {
  const [accounts, setAccounts] = useState<MockFinancialAccount[]>(initialMockFinancialAccounts);
  const [formDialog, setFormDialog] = useState<DialogMode>({ kind: "closed" });

  const sortedAccounts = useMemo(() => sortFinancialAccounts(accounts), [accounts]);

  const handleAddSubmit = (values: FinancialAccountFormValues) => {
    const account = buildAccountFromForm(values);
    if (!account) {
      return;
    }

    setAccounts((current) => [...current, account]);
    setFormDialog({ kind: "closed" });
  };

  const handleEditSubmit = (values: FinancialAccountFormValues) => {
    if (formDialog.kind !== "edit") {
      return;
    }

    const account = buildAccountFromForm(values, formDialog.account);
    if (!account) {
      return;
    }

    const accountId = formDialog.account.id;
    setAccounts((current) =>
      current.map((entry) => (entry.id === accountId ? account : entry)),
    );
    setFormDialog({ kind: "closed" });
  };

  const handleDelete = () => {
    if (formDialog.kind !== "edit") {
      return;
    }

    const accountId = formDialog.account.id;
    setAccounts((current) => current.filter((account) => account.id !== accountId));
    setFormDialog({ kind: "closed" });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-rosie-500">Money in one place</p>
          <h1 className="mt-1 text-3xl font-bold text-sage-700">Financial Accounts</h1>
          <p className="mt-2 max-w-2xl text-sage-600">
            A compact register of checking, savings, cards, and cash. Balances here are mocked until
            bank linking is wired up.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setFormDialog({ kind: "add" })}
          className={primaryButtonClassName}
        >
          Add Account
        </button>
      </div>

      {sortedAccounts.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-sage-200 bg-white p-8 text-center shadow-sm">
          <h2 className="text-lg font-semibold text-sage-700">No financial accounts yet</h2>
          <p className="mt-2 text-sm text-sage-600">
            Add an account to track balances alongside your budget.
          </p>
        </section>
      ) : (
        <FinancialAccountsTable
          accounts={sortedAccounts}
          onEdit={(account) => setFormDialog({ kind: "edit", account })}
        />
      )}

      {formDialog.kind === "add" && (
        <AccountFormDialog
          mode="add"
          onClose={() => setFormDialog({ kind: "closed" })}
          onSubmit={handleAddSubmit}
        />
      )}

      {formDialog.kind === "edit" && (
        <AccountFormDialog
          mode="edit"
          account={formDialog.account}
          onClose={() => setFormDialog({ kind: "closed" })}
          onSubmit={handleEditSubmit}
          onDelete={handleDelete}
        />
      )}
    </div>
  );
}
