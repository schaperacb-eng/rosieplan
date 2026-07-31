"use client";

import {
  deleteAsset,
  updateAsset,
} from "@/app/dashboard/assets/actions";
import AssetFormModal from "@/components/asset-form-modal";
import { calculateProjectedPayoffDate } from "@/lib/loans/calculations";
import {
  formatCurrency,
  formatDate,
  getAssetStatusLabel,
  getAssetTypeLabel,
} from "@/lib/assets/utils";
import { formatInterestRate, formatLoanDate, getDebtTypeLabel } from "@/lib/loans/utils";
import type { AssetWithEquity, LinkedLoan } from "@/lib/types/asset";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50";

type AssetDetailsDashboardProps = {
  asset: AssetWithEquity;
  loans: LinkedLoan[];
  linkedLoanIds: string[];
};

export default function AssetDetailsDashboard({
  asset,
  loans,
  linkedLoanIds,
}: AssetDetailsDashboardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [showEdit, setShowEdit] = useState(false);

  const runAction = (action: () => Promise<{ error?: string }>) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.error) {
        setError(result.error);
      } else {
        setShowEdit(false);
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link href="/dashboard/assets" className="text-sm font-medium text-rosie-600">
            ← Back to Assets
          </Link>
          <h1 className="mt-2 text-3xl font-bold text-sage-700">{asset.name}</h1>
          <p className="mt-2 text-sage-600">
            {getAssetTypeLabel(String(asset.asset_type))} ·{" "}
            {getAssetStatusLabel(asset.status)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowEdit(true)}
          className={secondaryButtonClassName}
        >
          Edit Asset
        </button>
      </div>

      {error && (
        <p className="rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-600">
          {error}
        </p>
      )}

      <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-sage-700">Asset Overview</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Estimated Value" value={formatCurrency(Number(asset.current_value))} />
          <Metric label="Purchase Price" value={asset.purchase_price !== null ? formatCurrency(Number(asset.purchase_price)) : "—"} />
          <Metric label="Purchase Date" value={formatDate(asset.purchase_date)} />
          <Metric label="Linked Debt" value={String(asset.linkedLoansCount)} />
        </div>
        {asset.notes && (
          <p className="mt-4 rounded-xl bg-cream/60 px-4 py-3 text-sm text-sage-700">
            {asset.notes}
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-sage-700">Equity Summary</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Metric label="Asset Value" value={formatCurrency(Number(asset.current_value))} />
          <Metric label="Total Linked Debt" value={formatCurrency(asset.linkedLoanBalance)} />
          <Metric
            label="Current Equity"
            value={formatCurrency(asset.equity)}
            highlight={asset.equity < 0}
          />
        </div>
      </section>

      <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-sage-700">Linked Debt</h2>
        {asset.linkedLoans.length === 0 ? (
          <p className="mt-3 text-sm text-sage-600">
            No debt is linked to this asset. Edit the asset to connect a mortgage,
            HELOC, or other financing.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {asset.linkedLoans.map((loan) => {
              const payoffDate = calculateProjectedPayoffDate({
                currentBalance: Number(loan.current_balance),
                regularPayment: Number(loan.regular_payment),
                annualInterestRate: Number(loan.annual_interest_rate),
                frequency: loan.payment_frequency as "monthly" | "biweekly" | "weekly",
                balanceAsOfDate: loan.balance_as_of_date,
                firstPaymentDate: loan.first_payment_date,
                dueDay: loan.due_day,
                extraPerPeriod: Number(loan.planned_extra_payment ?? 0),
              });

              return (
                <div
                  key={loan.id}
                  className="rounded-xl border border-sage-100 bg-cream/40 px-4 py-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="font-semibold text-sage-700">{loan.name}</p>
                      <p className="mt-1 text-sm text-sage-600">
                        {getDebtTypeLabel(loan.debt_type)} · {loan.lender || "No lender"} ·{" "}
                        {loan.status.replace("_", " ")}
                      </p>
                    </div>
                    <Link
                      href={`/dashboard/debt/${loan.id}`}
                      className={secondaryButtonClassName}
                    >
                      View Debt
                    </Link>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Metric label="Current Balance" value={formatCurrency(Number(loan.current_balance))} compact />
                    <Metric label="Interest Rate" value={formatInterestRate(Number(loan.annual_interest_rate))} compact />
                    <Metric label="Regular Payment" value={formatCurrency(Number(loan.regular_payment))} compact />
                    <Metric label="Estimated Payoff" value={payoffDate ? formatLoanDate(payoffDate) : "—"} compact />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {showEdit && (
        <AssetFormModal
          mode="edit"
          asset={asset}
          loans={loans}
          selectedLoanIds={linkedLoanIds}
          isPending={isPending}
          onClose={() => setShowEdit(false)}
          onSubmit={(formData) => runAction(() => updateAsset(asset.id, formData))}
          onDelete={() => {
            const confirmed = window.confirm(
              `Delete "${asset.name}"? Linked debt relationships will be removed, but the debt accounts themselves will remain.`,
            );
            if (!confirmed) {
              return;
            }
            runAction(async () => {
              const result = await deleteAsset(asset.id);
              if (!result.error) {
                router.push("/dashboard/assets");
              }
              return result;
            });
          }}
        />
      )}
    </div>
  );
}

function Metric({
  label,
  value,
  highlight = false,
  compact = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "" : "rounded-xl border border-sage-100 bg-cream/40 px-4 py-3"}>
      <p className={`font-medium text-sage-600 ${compact ? "text-xs" : "text-sm"}`}>
        {label}
      </p>
      <p
        className={`mt-1 font-semibold ${
          highlight ? "text-rosie-600" : "text-sage-700"
        } ${compact ? "text-sm" : "text-base"}`}
      >
        {value}
      </p>
    </div>
  );
}
