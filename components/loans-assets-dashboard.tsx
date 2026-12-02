"use client";

import {
  createAsset,
  createLoan,
  deleteAsset,
  deleteLoan,
  updateAsset,
  updateLoan,
} from "@/app/dashboard/loans-assets/actions";
import {
  assetTypeOptions,
  buildAssetsWithEquity,
  buildLoansAssetsSummary,
  formatCurrency,
  formatDate,
  formatInterestRate,
  getAssetName,
  getAssetTypeLabel,
  getLoanTypeLabel,
  loanTypeOptions,
} from "@/lib/loans-assets/utils";
import type {
  Asset,
  AssetFormData,
  AssetType,
  Loan,
  LoanFormData,
  LoanType,
} from "@/lib/types/loans-assets";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";

const inputClassName =
  "mt-1.5 w-full rounded-xl border border-sage-200 bg-cream px-4 py-2.5 text-sage-700 outline-none transition-colors focus:border-rosie-400 focus:ring-2 focus:ring-rosie-100";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50 disabled:cursor-not-allowed disabled:opacity-60";

const dangerButtonClassName =
  "rounded-full border border-rosie-200 bg-white px-4 py-2 text-sm font-medium text-rosie-600 transition-colors hover:bg-rosie-50 disabled:cursor-not-allowed disabled:opacity-60";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 disabled:cursor-not-allowed disabled:opacity-60";

type LoansAssetsDashboardProps = {
  assets: Asset[];
  loans: Loan[];
  userEmail: string;
};

type ModalMode =
  | { kind: "closed" }
  | { kind: "add-asset" }
  | { kind: "edit-asset"; asset: Asset }
  | { kind: "add-loan" }
  | { kind: "edit-loan"; loan: Loan };

export default function LoansAssetsDashboard({
  assets,
  loans,
  userEmail,
}: LoansAssetsDashboardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalMode>({ kind: "closed" });

  const assetsWithEquity = useMemo(
    () => buildAssetsWithEquity(assets, loans),
    [assets, loans],
  );
  const summary = useMemo(
    () => buildLoansAssetsSummary(assets, loans),
    [assets, loans],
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

  const handleDeleteAsset = (asset: Asset) => {
    const confirmed = window.confirm(
      `Delete "${asset.name}"? Linked loans will remain, but their asset link will be cleared.`,
    );
    if (!confirmed) {
      return;
    }
    runAction(() => deleteAsset(asset.id));
  };

  const handleDeleteLoan = (loan: Loan) => {
    const confirmed = window.confirm(
      `Delete "${loan.name}"? This cannot be undone.`,
    );
    if (!confirmed) {
      return;
    }
    runAction(() => deleteLoan(loan.id));
  };

  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm font-medium text-rosie-500">Wealth overview</p>
        <h1 className="mt-1 text-3xl font-bold text-sage-700">Loans & Assets</h1>
        <p className="mt-2 text-sage-600">
          Signed in as{" "}
          <span className="font-medium text-sage-700">{userEmail}</span>
        </p>
      </div>

      {error && (
        <p className="rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-600">
          {error}
        </p>
      )}

      <SummaryCards summary={summary} />

      <AssetsSection
        assets={assetsWithEquity}
        isPending={isPending}
        onAdd={() => setModal({ kind: "add-asset" })}
        onEdit={(asset) => setModal({ kind: "edit-asset", asset })}
        onDelete={handleDeleteAsset}
      />

      <LoansSection
        loans={loans}
        assets={assets}
        isPending={isPending}
        onAdd={() => setModal({ kind: "add-loan" })}
        onEdit={(loan) => setModal({ kind: "edit-loan", loan })}
        onDelete={handleDeleteLoan}
      />

      {modal.kind !== "closed" && (
        <Modal
          title={
            modal.kind === "add-asset"
              ? "Add Asset"
              : modal.kind === "edit-asset"
                ? "Edit Asset"
                : modal.kind === "add-loan"
                  ? "Add Loan"
                  : "Edit Loan"
          }
          onClose={() => setModal({ kind: "closed" })}
        >
          {(modal.kind === "add-asset" || modal.kind === "edit-asset") && (
            <AssetForm
              initialAsset={modal.kind === "edit-asset" ? modal.asset : undefined}
              isPending={isPending}
              onCancel={() => setModal({ kind: "closed" })}
              onSubmit={(formData) =>
                runAction(() =>
                  modal.kind === "edit-asset"
                    ? updateAsset(modal.asset.id, formData)
                    : createAsset(formData),
                )
              }
            />
          )}

          {(modal.kind === "add-loan" || modal.kind === "edit-loan") && (
            <LoanForm
              assets={assets}
              initialLoan={modal.kind === "edit-loan" ? modal.loan : undefined}
              isPending={isPending}
              onCancel={() => setModal({ kind: "closed" })}
              onSubmit={(formData) =>
                runAction(() =>
                  modal.kind === "edit-loan"
                    ? updateLoan(modal.loan.id, formData)
                    : createLoan(formData),
                )
              }
            />
          )}
        </Modal>
      )}
    </div>
  );
}

function SummaryCards({
  summary,
}: {
  summary: ReturnType<typeof buildLoansAssetsSummary>;
}) {
  const cards = [
    { label: "Total Asset Value", value: summary.totalAssetValue },
    { label: "Total Loan Balance", value: summary.totalLoanBalance },
    { label: "Total Monthly Loan Payments", value: summary.totalMonthlyPayments },
    { label: "Estimated Net Worth", value: summary.estimatedNetWorth },
  ];

  return (
    <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => (
        <div
          key={card.label}
          className="rounded-2xl border border-sage-100 bg-white p-5 shadow-sm"
        >
          <p className="text-sm font-medium text-sage-600">{card.label}</p>
          <p
            className={`mt-2 text-xl font-bold ${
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

function AssetsSection({
  assets,
  isPending,
  onAdd,
  onEdit,
  onDelete,
}: {
  assets: ReturnType<typeof buildAssetsWithEquity>;
  isPending: boolean;
  onAdd: () => void;
  onEdit: (asset: Asset) => void;
  onDelete: (asset: Asset) => void;
}) {
  return (
    <section className="rounded-2xl border border-sage-100 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-sage-100 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-lg font-semibold text-sage-700">Assets</h2>
        <button
          type="button"
          onClick={onAdd}
          disabled={isPending}
          className={primaryButtonClassName}
        >
          + Add Asset
        </button>
      </div>

      {assets.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sage-700 font-medium">No assets yet</p>
          <p className="mt-2 text-sm text-sage-600">
            Track homes, vehicles, investments, and other valuable property here.
          </p>
        </div>
      ) : (
        <div className="max-w-full overflow-x-auto">
          <table className="min-w-[900px] w-full text-left text-sm">
            <thead className="border-b border-sage-100 bg-cream/60 text-sage-600">
              <tr>
                <th className="px-4 py-3 font-medium">Asset name</th>
                <th className="px-4 py-3 font-medium">Asset type</th>
                <th className="px-4 py-3 font-medium text-right">Current value</th>
                <th className="px-4 py-3 font-medium text-right">Purchase price</th>
                <th className="px-4 py-3 font-medium">Purchase date</th>
                <th className="px-4 py-3 font-medium text-right">Equity</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-100">
              {assets.map((asset) => (
                <tr key={asset.id} className="text-sage-700">
                  <td className="px-4 py-3 font-medium">{asset.name}</td>
                  <td className="px-4 py-3">{getAssetTypeLabel(asset.asset_type)}</td>
                  <td className="px-4 py-3 text-right">
                    {formatCurrency(Number(asset.current_value))}
                  </td>
                  <td className="px-4 py-3 text-right text-sage-600">
                    {asset.purchase_price !== null
                      ? formatCurrency(Number(asset.purchase_price))
                      : "—"}
                  </td>
                  <td className="px-4 py-3">{formatDate(asset.purchase_date)}</td>
                  <td
                    className={`px-4 py-3 text-right font-semibold ${
                      asset.equity < 0 ? "text-rosie-600" : "text-sage-700"
                    }`}
                  >
                    {asset.equity < 0
                      ? `(${formatCurrency(Math.abs(asset.equity))} negative equity)`
                      : formatCurrency(asset.equity)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => onEdit(asset)}
                        className={secondaryButtonClassName}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => onDelete(asset)}
                        className={dangerButtonClassName}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function LoansSection({
  loans,
  assets,
  isPending,
  onAdd,
  onEdit,
  onDelete,
}: {
  loans: Loan[];
  assets: Asset[];
  isPending: boolean;
  onAdd: () => void;
  onEdit: (loan: Loan) => void;
  onDelete: (loan: Loan) => void;
}) {
  return (
    <section className="rounded-2xl border border-sage-100 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-sage-100 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-lg font-semibold text-sage-700">Loans</h2>
        <button
          type="button"
          onClick={onAdd}
          disabled={isPending}
          className={primaryButtonClassName}
        >
          + Add Loan
        </button>
      </div>

      {loans.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="font-medium text-sage-700">No loans yet</p>
          <p className="mt-2 text-sm text-sage-600">
            Add mortgages, auto loans, credit cards, and other debts to track balances.
          </p>
        </div>
      ) : (
        <div className="max-w-full overflow-x-auto">
          <table className="min-w-[1100px] w-full text-left text-sm">
            <thead className="border-b border-sage-100 bg-cream/60 text-sage-600">
              <tr>
                <th className="px-4 py-3 font-medium">Loan name</th>
                <th className="px-4 py-3 font-medium">Loan type</th>
                <th className="px-4 py-3 font-medium">Linked asset</th>
                <th className="px-4 py-3 font-medium">Lender</th>
                <th className="px-4 py-3 font-medium text-right">Original balance</th>
                <th className="px-4 py-3 font-medium text-right">Current balance</th>
                <th className="px-4 py-3 font-medium text-right">Interest rate</th>
                <th className="px-4 py-3 font-medium text-right">Monthly payment</th>
                <th className="px-4 py-3 font-medium">Next payment date</th>
                <th className="px-4 py-3 font-medium">Estimated payoff date</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sage-100">
              {loans.map((loan) => (
                <tr key={loan.id} className="text-sage-700">
                  <td className="px-4 py-3 font-medium">{loan.name}</td>
                  <td className="px-4 py-3">{getLoanTypeLabel(loan.loan_type)}</td>
                  <td className="px-4 py-3">{getAssetName(loan.asset_id, assets)}</td>
                  <td className="px-4 py-3">{loan.lender?.trim() || "—"}</td>
                  <td className="px-4 py-3 text-right">
                    {formatCurrency(Number(loan.original_balance))}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {formatCurrency(Number(loan.current_balance))}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {formatInterestRate(
                      loan.interest_rate !== null
                        ? Number(loan.interest_rate)
                        : null,
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {loan.monthly_payment !== null
                      ? formatCurrency(Number(loan.monthly_payment))
                      : "—"}
                  </td>
                  <td className="px-4 py-3">{formatDate(loan.next_payment_date)}</td>
                  <td className="px-4 py-3">{formatDate(loan.payoff_date)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => onEdit(loan)}
                        className={secondaryButtonClassName}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => onDelete(loan)}
                        className={dangerButtonClassName}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-sage-900/40 p-4 sm:items-center">
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0"
        onClick={onClose}
      />
      <div className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-sage-100 bg-white p-6 shadow-xl">
        <div className="mb-5 flex items-start justify-between gap-4">
          <h3 className="text-xl font-semibold text-sage-700">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1 text-sm text-sage-500 transition-colors hover:bg-sage-50 hover:text-sage-700"
          >
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

type AssetFormState = {
  name: string;
  assetType: AssetType;
  currentValue: string;
  purchasePrice: string;
  purchaseDate: string;
  notes: string;
};

function AssetForm({
  initialAsset,
  isPending,
  onCancel,
  onSubmit,
}: {
  initialAsset?: Asset;
  isPending: boolean;
  onCancel: () => void;
  onSubmit: (formData: AssetFormData) => void;
}) {
  const [form, setForm] = useState<AssetFormState>({
    name: initialAsset?.name ?? "",
    assetType: initialAsset?.asset_type ?? "home",
    currentValue: initialAsset ? String(initialAsset.current_value) : "",
    purchasePrice:
      initialAsset?.purchase_price !== null &&
      initialAsset?.purchase_price !== undefined
        ? String(initialAsset.purchase_price)
        : "",
    purchaseDate: initialAsset?.purchase_date?.split("T")[0] ?? "",
    notes: initialAsset?.notes ?? "",
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          name: form.name,
          asset_type: form.assetType,
          current_value: Number(form.currentValue),
          purchase_price: form.purchasePrice ? Number(form.purchasePrice) : null,
          purchase_date: form.purchaseDate || null,
          notes: form.notes.trim() || null,
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="asset-name" className="block text-sm font-medium text-sage-700">
            Asset name
          </label>
          <input
            id="asset-name"
            required
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            className={inputClassName}
          />
        </div>
        <div>
          <label htmlFor="asset-type" className="block text-sm font-medium text-sage-700">
            Asset type
          </label>
          <select
            id="asset-type"
            value={form.assetType}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                assetType: event.target.value as AssetType,
              }))
            }
            className={inputClassName}
          >
            {assetTypeOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="asset-current-value" className="block text-sm font-medium text-sage-700">
            Current value
          </label>
          <input
            id="asset-current-value"
            type="number"
            min="0"
            step="0.01"
            required
            value={form.currentValue}
            onChange={(event) =>
              setForm((current) => ({ ...current, currentValue: event.target.value }))
            }
            className={inputClassName}
          />
        </div>
        <div>
          <label htmlFor="asset-purchase-price" className="block text-sm font-medium text-sage-700">
            Purchase price
          </label>
          <input
            id="asset-purchase-price"
            type="number"
            min="0"
            step="0.01"
            value={form.purchasePrice}
            onChange={(event) =>
              setForm((current) => ({ ...current, purchasePrice: event.target.value }))
            }
            className={inputClassName}
            placeholder="Optional"
          />
        </div>
        <div>
          <label htmlFor="asset-purchase-date" className="block text-sm font-medium text-sage-700">
            Purchase date
          </label>
          <input
            id="asset-purchase-date"
            type="date"
            value={form.purchaseDate}
            onChange={(event) =>
              setForm((current) => ({ ...current, purchaseDate: event.target.value }))
            }
            className={inputClassName}
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="asset-notes" className="block text-sm font-medium text-sage-700">
            Notes
          </label>
          <textarea
            id="asset-notes"
            rows={3}
            value={form.notes}
            onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
            className={inputClassName}
            placeholder="Optional"
          />
        </div>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="submit" disabled={isPending} className={primaryButtonClassName}>
          {isPending ? "Saving..." : initialAsset ? "Save Asset" : "Add Asset"}
        </button>
        <button type="button" disabled={isPending} onClick={onCancel} className={secondaryButtonClassName}>
          Cancel
        </button>
      </div>
    </form>
  );
}

type LoanFormState = {
  name: string;
  loanType: LoanType;
  assetId: string;
  lender: string;
  originalBalance: string;
  currentBalance: string;
  interestRate: string;
  monthlyPayment: string;
  startDate: string;
  payoffDate: string;
  nextPaymentDate: string;
  notes: string;
};

function LoanForm({
  assets,
  initialLoan,
  isPending,
  onCancel,
  onSubmit,
}: {
  assets: Asset[];
  initialLoan?: Loan;
  isPending: boolean;
  onCancel: () => void;
  onSubmit: (formData: LoanFormData) => void;
}) {
  const [form, setForm] = useState<LoanFormState>({
    name: initialLoan?.name ?? "",
    loanType: initialLoan?.loan_type ?? "mortgage",
    assetId: initialLoan?.asset_id ?? "",
    lender: initialLoan?.lender ?? "",
    originalBalance: initialLoan ? String(initialLoan.original_balance) : "",
    currentBalance: initialLoan ? String(initialLoan.current_balance) : "",
    interestRate:
      initialLoan?.interest_rate !== null && initialLoan?.interest_rate !== undefined
        ? String(initialLoan.interest_rate)
        : "",
    monthlyPayment:
      initialLoan?.monthly_payment !== null &&
      initialLoan?.monthly_payment !== undefined
        ? String(initialLoan.monthly_payment)
        : "",
    startDate: initialLoan?.start_date?.split("T")[0] ?? "",
    payoffDate: initialLoan?.payoff_date?.split("T")[0] ?? "",
    nextPaymentDate: initialLoan?.next_payment_date?.split("T")[0] ?? "",
    notes: initialLoan?.notes ?? "",
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          name: form.name,
          loan_type: form.loanType,
          asset_id: form.assetId || null,
          lender: form.lender.trim() || null,
          original_balance: Number(form.originalBalance),
          current_balance: Number(form.currentBalance),
          interest_rate: form.interestRate ? Number(form.interestRate) : null,
          monthly_payment: form.monthlyPayment ? Number(form.monthlyPayment) : null,
          start_date: form.startDate || null,
          payoff_date: form.payoffDate || null,
          next_payment_date: form.nextPaymentDate || null,
          notes: form.notes.trim() || null,
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="loan-name" className="block text-sm font-medium text-sage-700">
            Loan name
          </label>
          <input
            id="loan-name"
            required
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            className={inputClassName}
          />
        </div>
        <div>
          <label htmlFor="loan-type" className="block text-sm font-medium text-sage-700">
            Loan type
          </label>
          <select
            id="loan-type"
            value={form.loanType}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                loanType: event.target.value as LoanType,
              }))
            }
            className={inputClassName}
          >
            {loanTypeOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="loan-asset" className="block text-sm font-medium text-sage-700">
            Linked asset
          </label>
          <select
            id="loan-asset"
            value={form.assetId}
            onChange={(event) =>
              setForm((current) => ({ ...current, assetId: event.target.value }))
            }
            className={inputClassName}
          >
            <option value="">No linked asset</option>
            {assets.map((asset) => (
              <option key={asset.id} value={asset.id}>
                {asset.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="loan-lender" className="block text-sm font-medium text-sage-700">
            Lender
          </label>
          <input
            id="loan-lender"
            value={form.lender}
            onChange={(event) =>
              setForm((current) => ({ ...current, lender: event.target.value }))
            }
            className={inputClassName}
            placeholder="Optional"
          />
        </div>
        <div>
          <label htmlFor="loan-original-balance" className="block text-sm font-medium text-sage-700">
            Original balance
          </label>
          <input
            id="loan-original-balance"
            type="number"
            min="0"
            step="0.01"
            required
            value={form.originalBalance}
            onChange={(event) =>
              setForm((current) => ({ ...current, originalBalance: event.target.value }))
            }
            className={inputClassName}
          />
        </div>
        <div>
          <label htmlFor="loan-current-balance" className="block text-sm font-medium text-sage-700">
            Current balance
          </label>
          <input
            id="loan-current-balance"
            type="number"
            min="0"
            step="0.01"
            required
            value={form.currentBalance}
            onChange={(event) =>
              setForm((current) => ({ ...current, currentBalance: event.target.value }))
            }
            className={inputClassName}
          />
        </div>
        <div>
          <label htmlFor="loan-interest-rate" className="block text-sm font-medium text-sage-700">
            Interest rate (%)
          </label>
          <input
            id="loan-interest-rate"
            type="number"
            min="0"
            step="0.01"
            value={form.interestRate}
            onChange={(event) =>
              setForm((current) => ({ ...current, interestRate: event.target.value }))
            }
            className={inputClassName}
            placeholder="Optional"
          />
        </div>
        <div>
          <label htmlFor="loan-monthly-payment" className="block text-sm font-medium text-sage-700">
            Monthly payment
          </label>
          <input
            id="loan-monthly-payment"
            type="number"
            min="0"
            step="0.01"
            value={form.monthlyPayment}
            onChange={(event) =>
              setForm((current) => ({ ...current, monthlyPayment: event.target.value }))
            }
            className={inputClassName}
            placeholder="Optional"
          />
        </div>
        <div>
          <label htmlFor="loan-start-date" className="block text-sm font-medium text-sage-700">
            Start date
          </label>
          <input
            id="loan-start-date"
            type="date"
            value={form.startDate}
            onChange={(event) =>
              setForm((current) => ({ ...current, startDate: event.target.value }))
            }
            className={inputClassName}
          />
        </div>
        <div>
          <label htmlFor="loan-next-payment-date" className="block text-sm font-medium text-sage-700">
            Next payment date
          </label>
          <input
            id="loan-next-payment-date"
            type="date"
            value={form.nextPaymentDate}
            onChange={(event) =>
              setForm((current) => ({ ...current, nextPaymentDate: event.target.value }))
            }
            className={inputClassName}
          />
        </div>
        <div>
          <label htmlFor="loan-payoff-date" className="block text-sm font-medium text-sage-700">
            Estimated payoff date
          </label>
          <input
            id="loan-payoff-date"
            type="date"
            value={form.payoffDate}
            onChange={(event) =>
              setForm((current) => ({ ...current, payoffDate: event.target.value }))
            }
            className={inputClassName}
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="loan-notes" className="block text-sm font-medium text-sage-700">
            Notes
          </label>
          <textarea
            id="loan-notes"
            rows={3}
            value={form.notes}
            onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
            className={inputClassName}
            placeholder="Optional"
          />
        </div>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="submit" disabled={isPending} className={primaryButtonClassName}>
          {isPending ? "Saving..." : initialLoan ? "Save Loan" : "Add Loan"}
        </button>
        <button type="button" disabled={isPending} onClick={onCancel} className={secondaryButtonClassName}>
          Cancel
        </button>
      </div>
    </form>
  );
}
