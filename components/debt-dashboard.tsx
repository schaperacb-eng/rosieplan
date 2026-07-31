"use client";

import {
  archiveLoan,
  createLoan,
  deleteLoan,
  updateLoan,
} from "@/app/dashboard/loans/actions";
import {
  calculateDebtSnapshot,
  calculateLoanProgress,
  calculateProjectedPayoffDate,
  normalizeLoan,
  resolveBalanceAsOfDate,
} from "@/lib/loans/calculations";
import { formatCurrency } from "@/lib/budget/utils";
import {
  formatInterestRate,
  formatLoanDate,
  getDebtTypeLabel,
  getPaymentFrequencyLabel,
} from "@/lib/loans/utils";
import type { Loan, LoanPayment } from "@/lib/types/loan";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import DebtFormModal from "@/components/debt-form-modal";
import CollapsibleSection from "@/components/collapsible-section";
import NetWorthSummary from "@/components/net-worth-summary";
import type { AssetSummary, LinkedAsset } from "@/lib/types/asset";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 disabled:cursor-not-allowed disabled:opacity-60";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50 disabled:cursor-not-allowed disabled:opacity-60";

type DebtDashboardProps = {
  loans: Loan[];
  payments: LoanPayment[];
  netWorthSummary: AssetSummary;
  linkedAssetsByLoanId: Record<string, LinkedAsset[]>;
};

type ModalMode =
  | { kind: "closed" }
  | { kind: "add" }
  | { kind: "edit"; loan: Loan };

export default function DebtDashboard({
  loans,
  payments,
  netWorthSummary,
  linkedAssetsByLoanId,
}: DebtDashboardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalMode>({ kind: "closed" });

  const normalizedLoans = useMemo(
    () => loans.map((loan) => normalizeLoan(loan as unknown as Record<string, unknown>)),
    [loans],
  );

  const debtSnapshot = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const paymentsThisYear = payments.filter((payment) =>
      payment.payment_date.startsWith(String(currentYear)),
    );

    return calculateDebtSnapshot({
      loans: normalizedLoans,
      paymentsThisYear,
      yearStartBalancesKnown: false,
      yearStartTotalBalance: null,
    });
  }, [normalizedLoans, payments]);

  const activeLoans = normalizedLoans.filter((loan) => loan.status === "active");
  const inactiveLoans = normalizedLoans.filter((loan) => loan.status !== "active");

  const runAction = (
    action: () => Promise<{ error?: string; message?: string }>,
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

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-rosie-500">Debt planning</p>
          <h1 className="mt-1 text-3xl font-bold text-sage-700">Debt</h1>
          <p className="mt-2 max-w-2xl text-sage-600">
            Track balances for loans, credit cards, and other debt. Connect ledger
            payments and see how extra principal changes your payoff date.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModal({ kind: "add" })}
          className={primaryButtonClassName}
        >
          Add Debt
        </button>
      </div>

      {error && (
        <p className="rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-600">
          {error}
        </p>
      )}

      <DebtSnapshotSection snapshot={debtSnapshot} />

      <NetWorthSummary
        netWorth={netWorthSummary.netWorth}
        totalAssetValue={netWorthSummary.totalAssetValue}
        totalActiveLoanBalance={netWorthSummary.totalDebt}
      />

      {normalizedLoans.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-sage-200 bg-white p-8 text-center shadow-sm">
          <h2 className="text-lg font-semibold text-sage-700">No debt yet</h2>
          <p className="mt-2 text-sage-600">
            Add debt to start tracking balances and connect payments from your monthly
            ledger.
          </p>
        </section>
      ) : (
        <>
          <section className="space-y-4">
            <h2 className="text-xl font-semibold text-sage-700">Active Debt</h2>
            {activeLoans.length === 0 ? (
              <p className="text-sm text-sage-600">No active debt right now.</p>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {activeLoans.map((loan) => (
                  <DebtCard
                    key={loan.id}
                    loan={loan}
                    linkedAssets={linkedAssetsByLoanId[loan.id] ?? []}
                  />
                ))}
              </div>
            )}
          </section>

          {inactiveLoans.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-xl font-semibold text-sage-700">
                Paid Off & Archived
              </h2>
              <div className="grid gap-4 lg:grid-cols-2">
                {inactiveLoans.map((loan) => (
                  <DebtCard
                    key={loan.id}
                    loan={loan}
                    linkedAssets={linkedAssetsByLoanId[loan.id] ?? []}
                    muted
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {modal.kind !== "closed" && (
        <DebtFormModal
          mode={modal.kind}
          loan={modal.kind === "edit" ? modal.loan : null}
          isPending={isPending}
          onClose={() => setModal({ kind: "closed" })}
          onSubmit={(formData) => {
            if (modal.kind === "add") {
              runAction(() => createLoan(formData));
              return;
            }

            runAction(() => updateLoan(modal.loan.id, formData));
          }}
          onArchive={
            modal.kind === "edit"
              ? () => runAction(() => archiveLoan(modal.loan.id))
              : undefined
          }
          onDelete={
            modal.kind === "edit"
              ? () => {
                  const confirmed = window.confirm(
                    `Delete "${modal.loan.name}"? This cannot be undone.`,
                  );
                  if (!confirmed) {
                    return;
                  }
                  runAction(() => deleteLoan(modal.loan.id));
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

function DebtSnapshotSection({
  snapshot,
}: {
  snapshot: ReturnType<typeof calculateDebtSnapshot>;
}) {
  const cards = [
    { label: "Total Debt", value: formatCurrency(snapshot.totalDebt) },
    {
      label: "Total Regular Monthly Payments",
      value: formatCurrency(snapshot.totalRegularPayments),
    },
    {
      label: "Weighted Average Interest Rate",
      value: `${snapshot.weightedAverageInterestRate.toFixed(2)}%`,
    },
    {
      label: "Debt-Free Date",
      value: snapshot.debtFreeDate ? formatLoanDate(snapshot.debtFreeDate) : "—",
    },
    {
      label: "Debt Reduction This Year",
      value:
        snapshot.debtReductionThisYear !== null
          ? formatCurrency(snapshot.debtReductionThisYear)
          : "—",
    },
  ];

  return (
    <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-sage-700">Debt Snapshot</h2>
      {snapshot.debtReductionMessage && (
        <p className="mt-2 text-sm text-sage-600">{snapshot.debtReductionMessage}</p>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-sage-100 bg-cream/40 px-4 py-3"
          >
            <p className="text-xs font-medium text-sage-600">{card.label}</p>
            <p className="mt-1 text-base font-bold text-sage-700">{card.value}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function DebtCard({
  loan,
  linkedAssets,
  muted = false,
}: {
  loan: Loan;
  linkedAssets: LinkedAsset[];
  muted?: boolean;
}) {
  const progress = calculateLoanProgress(loan);
  const payoffDate = calculateProjectedPayoffDate({
    currentBalance: Number(loan.current_balance),
    regularPayment: Number(loan.regular_payment),
    annualInterestRate: Number(loan.annual_interest_rate),
    frequency: loan.payment_frequency,
    balanceAsOfDate: loan.balance_as_of_date,
    firstPaymentDate: loan.first_payment_date,
    dueDay: loan.due_day,
    extraPerPeriod: Number(loan.planned_extra_payment ?? 0),
  });
  const balanceAsOfDate = resolveBalanceAsOfDate(loan.balance_as_of_date);

  return (
    <article
      className={`rounded-2xl border border-sage-100 bg-white p-5 shadow-sm ${
        muted ? "opacity-80" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-sage-700">{loan.name}</h3>
          <p className="mt-1 text-sm text-sage-600">
            {loan.lender || "No lender"} · {getDebtTypeLabel(loan.debt_type)}
          </p>
        </div>
        <span className="rounded-full bg-sage-100 px-3 py-1 text-xs font-medium text-sage-700">
          {loan.status.replace("_", " ")}
        </span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Stat label="Current balance" value={formatCurrency(progress.currentBalance)} />
        <Stat label="Original balance" value={formatCurrency(progress.originalBalance)} />
        <Stat label="Regular payment" value={formatCurrency(Number(loan.regular_payment))} />
        <Stat
          label="Interest rate"
          value={formatInterestRate(Number(loan.annual_interest_rate))}
        />
        <Stat
          label="Remaining payoff"
          value={payoffDate ? formatLoanDate(payoffDate) : "—"}
        />
        <Stat label="Balance as of" value={formatLoanDate(balanceAsOfDate)} />
        <Stat
          label="Next due"
          value={formatLoanDate(loan.first_payment_date ?? loan.next_payment_date)}
        />
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between text-sm text-sage-600">
          <span>{progress.percentPaidOff.toFixed(0)}% paid off</span>
          <span>{getPaymentFrequencyLabel(loan.payment_frequency)}</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-sage-100">
          <div
            className="h-full rounded-full bg-rosie-400"
            style={{ width: `${Math.min(progress.percentPaidOff, 100)}%` }}
          />
        </div>
      </div>

      <div className="mt-4 rounded-xl bg-cream/40 px-4 py-3 text-sm text-sage-700">
        <p className="font-medium text-sage-600">Secured By</p>
        {linkedAssets.length === 0 ? (
          <p className="mt-1 text-sage-600">No linked assets</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {linkedAssets.map((asset) => (
              <li key={asset.id}>
                <Link href={`/dashboard/assets/${asset.id}`} className="text-rosie-600 hover:text-rosie-700">
                  {asset.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-5">
        <Link href={`/dashboard/debt/${loan.id}`} className={secondaryButtonClassName}>
          View Details
        </Link>
      </div>
    </article>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-medium text-sage-600">{label}</p>
      <p className="mt-1 text-sm font-semibold text-sage-700">{value}</p>
    </div>
  );
}

export function CompactDebtSnapshot({
  loans,
  payments,
}: {
  loans: Loan[];
  payments: LoanPayment[];
}) {
  const normalizedLoans = loans.map((loan) =>
    normalizeLoan(loan as unknown as Record<string, unknown>),
  );
  const currentYear = new Date().getFullYear();
  const snapshot = calculateDebtSnapshot({
    loans: normalizedLoans,
    paymentsThisYear: payments.filter((payment) =>
      payment.payment_date.startsWith(String(currentYear)),
    ),
    yearStartBalancesKnown: false,
    yearStartTotalBalance: null,
  });
  const activeLoans = normalizedLoans
    .filter((loan) => loan.status === "active")
    .slice(0, 3);

  return (
    <CollapsibleSection
      title="Debt Snapshot"
      defaultOpen
      action={
        <Link href="/dashboard/debt" className="text-sm font-medium text-rosie-600">
          View All Debt
        </Link>
      }
      contentClassName="px-5 pb-5 pt-0 sm:px-5 sm:pb-5"
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["Total Debt", formatCurrency(snapshot.totalDebt)],
          [
            "Paid Down This Year",
            snapshot.debtReductionThisYear !== null
              ? formatCurrency(snapshot.debtReductionThisYear)
              : "—",
          ],
          ["Monthly Payments", formatCurrency(snapshot.totalRegularPayments)],
          ["Avg. Rate", `${snapshot.weightedAverageInterestRate.toFixed(2)}%`],
          [
            "Debt-Free Date",
            snapshot.debtFreeDate ? formatLoanDate(snapshot.debtFreeDate) : "—",
          ],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-sage-100 bg-cream/40 px-3 py-3">
            <p className="text-xs text-sage-600">{label}</p>
            <p className="mt-1 text-sm font-semibold text-sage-700">{value}</p>
          </div>
        ))}
      </div>
      {activeLoans.length > 0 && (
        <div className="mt-4 space-y-3">
          {activeLoans.map((loan) => {
            const progress = calculateLoanProgress(loan);
            return (
              <div key={loan.id} className="rounded-xl border border-sage-100 px-3 py-3">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="font-medium text-sage-700">{loan.name}</span>
                  <span className="text-sage-600">
                    {formatCurrency(progress.currentBalance)}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sage-100">
                  <div
                    className="h-full rounded-full bg-rosie-400"
                    style={{ width: `${Math.min(progress.percentPaidOff, 100)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </CollapsibleSection>
  );
}
