"use client";

import {
  createAsset,
  deleteAsset,
  updateAsset,
} from "@/app/dashboard/assets/actions";
import AssetFormModal from "@/components/asset-form-modal";
import DebtToAssetSummary from "@/components/debt-to-asset-summary";
import NetWorthSummary from "@/components/net-worth-summary";
import {
  formatCurrency,
  getAssetStatusLabel,
  getAssetTypeLabel,
} from "@/lib/assets/utils";
import type {
  AssetSummary,
  AssetWithEquity,
  LinkedLoan,
} from "@/lib/types/asset";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 disabled:cursor-not-allowed disabled:opacity-60";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50 disabled:cursor-not-allowed disabled:opacity-60";

type AssetsDashboardProps = {
  assetsWithEquity: AssetWithEquity[];
  summary: AssetSummary;
  loans: LinkedLoan[];
  linkedLoanIdsByAssetId: Record<string, string[]>;
};

type ModalMode =
  | { kind: "closed" }
  | { kind: "add" }
  | { kind: "edit"; asset: AssetWithEquity };

export default function AssetsDashboard({
  assetsWithEquity,
  summary,
  loans,
  linkedLoanIdsByAssetId,
}: AssetsDashboardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalMode>({ kind: "closed" });

  const runAction = (action: () => Promise<{ error?: string }>) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.error) {
        setError(result.error);
      } else {
        setModal({ kind: "closed" });
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-rosie-500">What you own</p>
          <h1 className="mt-1 text-3xl font-bold text-sage-700">Assets</h1>
          <p className="mt-2 max-w-2xl text-sage-600">
            Track property, vehicles, investments, and other valuable items. Link
            one or more debt accounts to see equity for each asset.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModal({ kind: "add" })}
          className={primaryButtonClassName}
        >
          Add Asset
        </button>
      </div>

      {error && (
        <p className="rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-600">
          {error}
        </p>
      )}

      <DebtToAssetSummary summary={summary} />

      <NetWorthSummary
        netWorth={summary.netWorth}
        totalAssetValue={summary.totalAssetValue}
        totalActiveLoanBalance={summary.totalDebt}
      />

      {assetsWithEquity.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-sage-200 bg-white p-8 text-center shadow-sm">
          <h2 className="text-lg font-semibold text-sage-700">No assets yet</h2>
          <p className="mt-2 text-sage-600">
            Add homes, vehicles, land, and other property to track value and equity.
          </p>
        </section>
      ) : (
        <section className="rounded-2xl border border-sage-100 bg-white shadow-sm">
          <div className="max-w-full overflow-x-auto">
            <table className="min-w-[1080px] w-full text-left text-sm">
              <thead className="border-b border-sage-100 bg-cream/60 text-sage-600">
                <tr>
                  {[
                    "Asset",
                    "Type",
                    "Estimated Value",
                    "Linked Debt",
                    "Total Linked Balance",
                    "Equity",
                    "Status",
                    "Actions",
                  ].map((heading) => (
                    <th
                      key={heading}
                      className={`px-4 py-3 font-medium ${
                        heading === "Estimated Value" ||
                        heading === "Total Linked Balance" ||
                        heading === "Equity"
                          ? "text-right"
                          : ""
                      } ${heading === "Actions" ? "text-right" : ""}`}
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-sage-100">
                {assetsWithEquity.map((asset) => (
                  <tr key={asset.id} className="text-sage-700">
                    <td className="px-4 py-3 font-medium">{asset.name}</td>
                    <td className="px-4 py-3">
                      {getAssetTypeLabel(String(asset.asset_type))}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {formatCurrency(Number(asset.current_value))}
                    </td>
                    <td className="px-4 py-3">
                      {asset.linkedLoansCount === 0
                        ? "None"
                        : `${asset.linkedLoansCount} debt account${asset.linkedLoansCount === 1 ? "" : "s"}`}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {asset.linkedLoanBalance > 0
                        ? formatCurrency(asset.linkedLoanBalance)
                        : "—"}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-semibold ${
                        asset.equity < 0 ? "text-rosie-600" : "text-sage-700"
                      }`}
                    >
                      {formatCurrency(asset.equity)}
                    </td>
                    <td className="px-4 py-3">
                      {getAssetStatusLabel(asset.status)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <Link
                          href={`/dashboard/assets/${asset.id}`}
                          className={secondaryButtonClassName}
                        >
                          View
                        </Link>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => setModal({ kind: "edit", asset })}
                          className={secondaryButtonClassName}
                        >
                          Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {modal.kind !== "closed" && (
        <AssetFormModal
          mode={modal.kind}
          asset={modal.kind === "edit" ? modal.asset : null}
          loans={loans}
          selectedLoanIds={
            modal.kind === "edit"
              ? linkedLoanIdsByAssetId[modal.asset.id] ?? []
              : []
          }
          isPending={isPending}
          onClose={() => setModal({ kind: "closed" })}
          onSubmit={(formData) =>
            runAction(() =>
              modal.kind === "edit"
                ? updateAsset(modal.asset.id, formData)
                : createAsset(formData),
            )
          }
          onDelete={
            modal.kind === "edit"
              ? () => {
                  const confirmed = window.confirm(
                    `Delete "${modal.asset.name}"? Linked debt relationships will be removed, but the debt accounts themselves will remain.`,
                  );
                  if (!confirmed) {
                    return;
                  }
                  runAction(() => deleteAsset(modal.asset.id));
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
