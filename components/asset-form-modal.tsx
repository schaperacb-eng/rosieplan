"use client";

import {
  assetStatusOptions,
  assetTypeOptions,
  formatLoanOptionLabel,
} from "@/lib/assets/utils";
import type {
  Asset,
  AssetFormData,
  AssetStatus,
  AssetType,
  LinkedLoan,
} from "@/lib/types/asset";
import { useState } from "react";

const inputClassName =
  "mt-1.5 w-full rounded-xl border border-sage-200 bg-cream px-4 py-2.5 text-sage-700 outline-none transition-colors focus:border-rosie-400 focus:ring-2 focus:ring-rosie-100";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 disabled:cursor-not-allowed disabled:opacity-60";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50";

type AssetFormModalProps = {
  mode: "add" | "edit";
  asset?: Asset | null;
  loans: LinkedLoan[];
  selectedLoanIds?: string[];
  isPending: boolean;
  onClose: () => void;
  onSubmit: (formData: AssetFormData) => void;
  onDelete?: () => void;
};

export default function AssetFormModal({
  mode,
  asset,
  loans,
  selectedLoanIds = [],
  isPending,
  onClose,
  onSubmit,
  onDelete,
}: AssetFormModalProps) {
  const activeLoans = loans.filter((loan) => loan.status === "active");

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
          <h3 className="text-xl font-semibold text-sage-700">
            {mode === "add" ? "Add Asset" : "Edit Asset"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1 text-sm text-sage-500 transition-colors hover:bg-sage-50 hover:text-sage-700"
          >
            Close
          </button>
        </div>

        <AssetForm
          key={`${asset?.id ?? "new"}-${selectedLoanIds.join(",")}`}
          initialAsset={asset}
          activeLoans={activeLoans}
          selectedLoanIds={selectedLoanIds}
          isPending={isPending}
          onCancel={onClose}
          onSubmit={onSubmit}
          onDelete={onDelete}
        />
      </div>
    </div>
  );
}

function AssetForm({
  initialAsset,
  activeLoans,
  selectedLoanIds,
  isPending,
  onCancel,
  onSubmit,
  onDelete,
}: {
  initialAsset?: Asset | null;
  activeLoans: LinkedLoan[];
  selectedLoanIds: string[];
  isPending: boolean;
  onCancel: () => void;
  onSubmit: (formData: AssetFormData) => void;
  onDelete?: () => void;
}) {
  const defaultType = assetTypeOptions.some(
    (option) => option.value === initialAsset?.asset_type,
  )
    ? (initialAsset?.asset_type as AssetType)
    : "other";

  const [selectedLoans, setSelectedLoans] = useState<string[]>(selectedLoanIds);

  const toggleLoan = (loanId: string) => {
    setSelectedLoans((current) =>
      current.includes(loanId)
        ? current.filter((id) => id !== loanId)
        : [...current, loanId],
    );
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        onSubmit({
          name: String(formData.get("name") ?? ""),
          asset_type: String(formData.get("asset_type")) as AssetType,
          current_value: Number(formData.get("current_value")),
          purchase_price: formData.get("purchase_price")
            ? Number(formData.get("purchase_price"))
            : null,
          purchase_date: String(formData.get("purchase_date") || "") || null,
          loan_ids: selectedLoans,
          status: String(formData.get("status")) as AssetStatus,
          notes: String(formData.get("notes") ?? "").trim() || null,
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm text-sage-700 sm:col-span-2">
          Asset Name
          <input
            name="name"
            required
            defaultValue={initialAsset?.name ?? ""}
            className={inputClassName}
          />
        </label>

        <label className="block text-sm text-sage-700">
          Asset Type
          <select
            name="asset_type"
            defaultValue={defaultType}
            className={inputClassName}
          >
            {assetTypeOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm text-sage-700">
          Status
          <select
            name="status"
            defaultValue={initialAsset?.status ?? "active"}
            className={inputClassName}
          >
            {assetStatusOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm text-sage-700">
          Estimated Current Value
          <input
            name="current_value"
            type="number"
            min="0"
            step="0.01"
            required
            defaultValue={
              initialAsset ? String(initialAsset.current_value) : ""
            }
            className={inputClassName}
          />
        </label>

        <label className="block text-sm text-sage-700">
          Purchase Price
          <input
            name="purchase_price"
            type="number"
            min="0"
            step="0.01"
            defaultValue={
              initialAsset?.purchase_price !== null &&
              initialAsset?.purchase_price !== undefined
                ? String(initialAsset.purchase_price)
                : ""
            }
            className={inputClassName}
            placeholder="Optional"
          />
        </label>

        <label className="block text-sm text-sage-700">
          Purchase Date
          <input
            name="purchase_date"
            type="date"
            defaultValue={initialAsset?.purchase_date?.split("T")[0] ?? ""}
            className={inputClassName}
          />
        </label>

        <div className="sm:col-span-2">
          <p className="text-sm font-medium text-sage-700">Linked Debt</p>
          <p className="mt-1 text-sm text-sage-600">
            Select any active debt secured by this asset. Equity uses the total
            of linked debt balances.
          </p>
          {activeLoans.length === 0 ? (
            <p className="mt-3 rounded-xl bg-cream/60 px-4 py-3 text-sm text-sage-600">
              No active debt available to link.
            </p>
          ) : (
            <div className="mt-3 space-y-2 rounded-xl border border-sage-100 bg-cream/40 p-4">
              {activeLoans.map((loan) => (
                <label
                  key={loan.id}
                  className="flex cursor-pointer items-start gap-3 text-sm text-sage-700"
                >
                  <input
                    type="checkbox"
                    checked={selectedLoans.includes(loan.id)}
                    onChange={() => toggleLoan(loan.id)}
                    className="mt-1 accent-rosie-500"
                  />
                  <span>{formatLoanOptionLabel(loan)}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        <label className="block text-sm text-sage-700 sm:col-span-2">
          Notes
          <textarea
            name="notes"
            rows={3}
            defaultValue={initialAsset?.notes ?? ""}
            className={inputClassName}
            placeholder="Optional"
          />
        </label>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        <button type="submit" disabled={isPending} className={primaryButtonClassName}>
          {isPending ? "Saving..." : initialAsset ? "Save Asset" : "Add Asset"}
        </button>
        <button
          type="button"
          disabled={isPending}
          onClick={onCancel}
          className={secondaryButtonClassName}
        >
          Cancel
        </button>
        {onDelete && (
          <button
            type="button"
            disabled={isPending}
            onClick={onDelete}
            className="rounded-full border border-rosie-200 bg-white px-4 py-2 text-sm font-medium text-rosie-600 transition-colors hover:bg-rosie-50"
          >
            Delete Asset
          </button>
        )}
      </div>
    </form>
  );
}
