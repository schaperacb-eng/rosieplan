"use client";

import {
  updateLoan,
  updatePlannedExtraPayment,
} from "@/app/dashboard/loans/actions";
import {
  calculateExtraPaymentPlanner,
  calculateLoanProgress,
  calculateProjectedPayoffDate,
  calculateScheduledMaturityDate,
  generateHistoricalAmortizationSchedule,
  generateRemainingPayoffProjection,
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
import DebtFormModal from "@/components/debt-form-modal";
import type { LinkedAsset } from "@/lib/types/asset";
import type {
  Loan,
  LoanAdjustment,
  LoanPayment,
  LoanPaymentBudgetLink,
} from "@/lib/types/loan";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 disabled:cursor-not-allowed disabled:opacity-60";

type LoanDetailsDashboardProps = {
  loan: Loan;
  payments: LoanPayment[];
  adjustments: LoanAdjustment[];
  budgetLinks?: Record<string, LoanPaymentBudgetLink>;
  linkedAssets?: LinkedAsset[];
};

export default function DebtDetailsDashboard({
  loan: initialLoan,
  payments,
  adjustments,
  budgetLinks = {},
  linkedAssets = [],
}: LoanDetailsDashboardProps) {
  const router = useRouter();
  const loan = normalizeLoan(initialLoan as unknown as Record<string, unknown>);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [showEdit, setShowEdit] = useState(false);
  const [showHistoricalAmortization, setShowHistoricalAmortization] = useState(false);
  const [showPayoffProjection, setShowPayoffProjection] = useState(false);
  const [extraPerPeriod, setExtraPerPeriod] = useState("0");
  const [oneTimeExtra, setOneTimeExtra] = useState("0");
  const [oneTimeDate, setOneTimeDate] = useState(loan.first_payment_date ?? "");

  const progress = calculateLoanProgress(loan);
  const balanceAsOfDate = resolveBalanceAsOfDate(loan.balance_as_of_date);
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
  const scheduledMaturityDate = calculateScheduledMaturityDate({
    firstPaymentDate: loan.first_payment_date,
    termMonths: loan.term_months,
    frequency: loan.payment_frequency,
    dueDay: loan.due_day,
  });

  const historicalAmortization = useMemo(
    () => generateHistoricalAmortizationSchedule(loan),
    [
      initialLoan.original_balance,
      initialLoan.regular_payment,
      initialLoan.annual_interest_rate,
      initialLoan.payment_frequency,
      initialLoan.first_payment_date,
      initialLoan.due_day,
      initialLoan.term_months,
    ],
  );

  const payoffProjection = useMemo(
    () => generateRemainingPayoffProjection(loan, { maxPayments: 120 }),
    [
      initialLoan.current_balance,
      initialLoan.regular_payment,
      initialLoan.annual_interest_rate,
      initialLoan.payment_frequency,
      initialLoan.first_payment_date,
      initialLoan.due_day,
      initialLoan.planned_extra_payment,
      initialLoan.balance_as_of_date,
    ],
  );

  const planner = useMemo(
    () =>
      calculateExtraPaymentPlanner({
        loan,
        additionalPerPeriod: Number(extraPerPeriod || 0),
        oneTimeExtraPayment: Number(oneTimeExtra || 0),
        oneTimeExtraDate: oneTimeDate || null,
      }),
    [
      initialLoan,
      extraPerPeriod,
      oneTimeExtra,
      oneTimeDate,
    ],
  );

  const paymentTotals = payments.reduce(
    (totals, payment) => ({
      totalPayments: totals.totalPayments + Number(payment.total_payment),
      totalPrincipal: totals.totalPrincipal + Number(payment.principal_amount),
      totalInterest: totals.totalInterest + Number(payment.interest_amount),
      totalExtraPrincipal:
        totals.totalExtraPrincipal + Number(payment.extra_principal),
    }),
    {
      totalPayments: 0,
      totalPrincipal: 0,
      totalInterest: 0,
      totalExtraPrincipal: 0,
    },
  );

  const runAction = (action: () => Promise<{ error?: string; message?: string }>) => {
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
          <Link href="/dashboard/debt" className="text-sm font-medium text-rosie-600">
            ← Back to Debt
          </Link>
          <h1 className="mt-2 text-3xl font-bold text-sage-700">{loan.name}</h1>
          <p className="mt-2 text-sage-600">
            {getDebtTypeLabel(loan.debt_type)} · {loan.lender || "No lender"} ·{" "}
            {getPaymentFrequencyLabel(loan.payment_frequency)}
          </p>
        </div>
        <button type="button" onClick={() => setShowEdit(true)} className={secondaryButtonClassName}>
          Edit Debt
        </button>
      </div>

      {error && (
        <p className="rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-600">{error}</p>
      )}

      <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-sage-700">Secured By</h2>
        {linkedAssets.length === 0 ? (
          <p className="mt-3 text-sm text-sage-600">No assets are linked to this debt.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {linkedAssets.map((asset) => (
              <li key={asset.id}>
                <Link
                  href={`/dashboard/assets/${asset.id}`}
                  className="text-sm font-medium text-rosie-600 hover:text-rosie-700"
                >
                  {asset.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Current Balance" value={formatCurrency(progress.currentBalance)} />
          <Metric label="Original Balance" value={formatCurrency(progress.originalBalance)} />
          <Metric label="Interest Rate" value={formatInterestRate(Number(loan.annual_interest_rate))} />
          <Metric label="Regular Payment" value={formatCurrency(Number(loan.regular_payment))} />
          <Metric label="Remaining Payoff" value={payoffDate ? formatLoanDate(payoffDate) : "—"} />
          <Metric label="Balance As Of" value={formatLoanDate(balanceAsOfDate)} />
          <Metric
            label="Scheduled Maturity"
            value={scheduledMaturityDate ? formatLoanDate(scheduledMaturityDate) : "—"}
          />
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-sage-100">
          <div
            className="h-full rounded-full bg-rosie-400"
            style={{ width: `${Math.min(progress.percentPaidOff, 100)}%` }}
          />
        </div>
        <p className="mt-3 text-sm text-sage-600">
          {progress.percentPaidOff.toFixed(0)}% paid off based on original balance.
        </p>
      </section>

      <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-sage-700">Debt Overview</h2>
        <p className="mt-2 text-sm text-sage-600">
          Principal reduces your balance. Interest is the cost of borrowing and does not
          lower the amount you still owe.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Metric label="Debt Type" value={getDebtTypeLabel(loan.debt_type)} />
          <Metric label="Start Date" value={formatLoanDate(loan.start_date)} />
          <Metric label="First Payment Date" value={formatLoanDate(loan.first_payment_date)} />
          <Metric label="Due Day" value={loan.due_day ? String(loan.due_day) : "—"} />
          <Metric label="Term" value={loan.term_months ? `${loan.term_months} months` : "—"} />
          <Metric label="Status" value={loan.status.replace("_", " ")} />
          <Metric
            label="Planned Extra Payment"
            value={formatCurrency(Number(loan.planned_extra_payment ?? 0))}
          />
        </div>
        {loan.notes && (
          <p className="mt-4 rounded-xl bg-cream/60 px-4 py-3 text-sm text-sage-700">
            {loan.notes}
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-sage-700">Payment History</h2>
        {payments.length === 0 ? (
          <p className="mt-3 text-sm text-sage-600">
            No payments recorded yet. Link a cleared budget transaction to this loan to
            create payment history automatically.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-[960px] w-full text-left text-sm">
              <thead className="text-sage-600">
                <tr>
                  {[
                    "Date",
                    "Payment",
                    "Principal",
                    "Interest",
                    "Extra Principal",
                    "Beginning Balance",
                    "Ending Balance",
                    "Source",
                  ].map((heading) => (
                    <th key={heading} className="border-b border-sage-100 px-3 py-3 font-medium">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment.id} className="text-sage-700">
                    <td className="border-b border-sage-100 px-3 py-3">{formatLoanDate(payment.payment_date)}</td>
                    <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(Number(payment.total_payment))}</td>
                    <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(Number(payment.principal_amount))}</td>
                    <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(Number(payment.interest_amount))}</td>
                    <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(Number(payment.extra_principal))}</td>
                    <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(Number(payment.beginning_balance))}</td>
                    <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(Number(payment.ending_balance))}</td>
                    <td className="border-b border-sage-100 px-3 py-3">
                      {payment.source === "budget" && payment.budget_item_id && budgetLinks[payment.budget_item_id] ? (
                        <Link
                          href={`/dashboard?month=${budgetLinks[payment.budget_item_id].budgetMonth}`}
                          className="text-rosie-600 hover:text-rosie-700"
                        >
                          Budget
                        </Link>
                      ) : (
                        payment.source
                      )}
                    </td>
                  </tr>
                ))}
                <tr className="font-semibold text-sage-700">
                  <td className="border-b border-sage-100 px-3 py-3">Totals</td>
                  <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(paymentTotals.totalPayments)}</td>
                  <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(paymentTotals.totalPrincipal)}</td>
                  <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(paymentTotals.totalInterest)}</td>
                  <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(paymentTotals.totalExtraPrincipal)}</td>
                  <td className="border-b border-sage-100 px-3 py-3" colSpan={3} />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm">
        <button
          type="button"
          onClick={() => setShowPayoffProjection((current) => !current)}
          className="flex w-full items-center justify-between text-left"
        >
          <div>
            <h2 className="text-lg font-semibold text-sage-700">
              Remaining Payoff Projection
            </h2>
            <p className="mt-1 text-sm text-sage-600">
              Balance as of {formatLoanDate(balanceAsOfDate)}.
            </p>
          </div>
          <span className="text-sm text-rosie-600">
            {showPayoffProjection ? "Hide" : "Show"}
          </span>
        </button>
        {showPayoffProjection && (
          <div className="mt-4 overflow-x-auto">
            <p className="mb-3 text-sm text-sage-600">
              This forward-looking estimate starts from the current balance and projects
              remaining payments from {formatLoanDate(balanceAsOfDate)}.
            </p>
            <ScheduleTable rows={payoffProjection} />
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm">
        <button
          type="button"
          onClick={() => setShowHistoricalAmortization((current) => !current)}
          className="flex w-full items-center justify-between text-left"
        >
          <div>
            <h2 className="text-lg font-semibold text-sage-700">
              Original Amortization Schedule
            </h2>
            <p className="mt-1 text-sm text-sage-600">
              Contractual schedule from the original loan terms.
            </p>
          </div>
          <span className="text-sm text-rosie-600">
            {showHistoricalAmortization ? "Hide" : "Show"}
          </span>
        </button>
        {showHistoricalAmortization && (
          <div className="mt-4 overflow-x-auto">
            <p className="mb-3 text-sm text-sage-600">
              This schedule starts at the original balance on the first payment date.
              Unless RosiePlan contains the full payment history, it does not reflect
              the actual current balance today.
            </p>
            <ScheduleTable rows={historicalAmortization} />
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-sage-700">Extra Payment Planner</h2>
        <p className="mt-2 text-sm text-sage-600">
          See how an extra payment changes your payoff date and interest cost. This planner
          does not save until you choose to use it as your planned extra payment.
        </p>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <label className="block text-sm text-sage-700 lg:col-span-2">
            Additional Payment Per Period
            <div className="mt-1.5 grid gap-3 sm:grid-cols-[1fr_auto]">
              <input
                type="range"
                min="0"
                max="1000"
                step="25"
                value={Math.min(Number(extraPerPeriod || 0), 1000)}
                onChange={(event) => setExtraPerPeriod(event.target.value)}
                className="w-full accent-rosie-500"
                aria-hidden
              />
              <input
                type="number"
                min="0"
                step="0.01"
                value={extraPerPeriod}
                onChange={(event) => setExtraPerPeriod(event.target.value)}
                className="w-full rounded-xl border border-sage-200 bg-cream px-4 py-2.5 sm:w-40"
                aria-label="Additional payment per period in dollars"
              />
            </div>
          </label>
          <label className="block text-sm text-sage-700">
            Optional One-Time Extra Payment
            <input
              type="number"
              min="0"
              step="0.01"
              value={oneTimeExtra}
              onChange={(event) => setOneTimeExtra(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-sage-200 bg-cream px-4 py-2.5"
            />
          </label>
          <label className="block text-sm text-sage-700 lg:col-span-2">
            One-Time Payment Date
            <input
              type="date"
              value={oneTimeDate}
              onChange={(event) => setOneTimeDate(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-sage-200 bg-cream px-4 py-2.5"
            />
          </label>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Metric label="Current Payoff Date" value={planner.currentPayoffDate ? formatLoanDate(planner.currentPayoffDate) : "—"} />
          <Metric label="New Payoff Date" value={planner.newPayoffDate ? formatLoanDate(planner.newPayoffDate) : "—"} />
          <Metric label="Time Saved" value={`${planner.timeSavedMonths} payments`} />
          <Metric label="Current Remaining Interest" value={formatCurrency(planner.currentRemainingInterest)} />
          <Metric label="New Remaining Interest" value={formatCurrency(planner.newRemainingInterest)} />
          <Metric label="Interest Saved" value={formatCurrency(planner.interestSaved)} />
          <Metric label="Payments Saved" value={String(planner.paymentsSaved)} />
        </div>
        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            runAction(() =>
              updatePlannedExtraPayment(loan.id, Number(extraPerPeriod || 0)),
            )
          }
          className={`${primaryButtonClassName} mt-4`}
        >
          Use this as my planned extra payment
        </button>
      </section>

      <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-sage-700">Balance Adjustments</h2>
        {adjustments.length === 0 ? (
          <p className="mt-3 text-sm text-sage-600">No balance adjustments recorded.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {adjustments.map((adjustment) => (
              <div
                key={adjustment.id}
                className="rounded-xl border border-sage-100 bg-cream/40 px-4 py-3 text-sm text-sage-700"
              >
                <p className="font-medium">
                  {formatLoanDate(adjustment.adjustment_date)} · {adjustment.adjustment_type}
                </p>
                <p className="mt-1">{formatCurrency(Number(adjustment.adjustment_amount))}</p>
                {adjustment.description && (
                  <p className="mt-1 text-sage-600">{adjustment.description}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {showEdit && (
        <DebtFormModal
          mode="edit"
          loan={loan}
          isPending={isPending}
          onClose={() => setShowEdit(false)}
          onSubmit={(formData) => runAction(() => updateLoan(loan.id, formData))}
        />
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-sage-100 bg-cream/40 px-4 py-3">
      <p className="text-xs font-medium text-sage-600">{label}</p>
      <p className="mt-1 text-sm font-semibold text-sage-700">{value}</p>
    </div>
  );
}

function ScheduleTable({
  rows,
}: {
  rows: Array<{
    paymentNumber: number;
    dueDate: string;
    beginningBalance: number;
    payment: number;
    principal: number;
    interest: number;
    extraPrincipal: number;
    endingBalance: number;
  }>;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-sage-600">No schedule rows to display.</p>;
  }

  return (
    <table className="min-w-[960px] w-full text-left text-sm">
      <thead className="text-sage-600">
        <tr>
          {[
            "#",
            "Due Date",
            "Beginning Balance",
            "Payment",
            "Principal",
            "Interest",
            "Extra Principal",
            "Ending Balance",
          ].map((heading) => (
            <th key={heading} className="border-b border-sage-100 px-3 py-3 font-medium">
              {heading}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.paymentNumber} className="text-sage-700">
            <td className="border-b border-sage-100 px-3 py-3">{row.paymentNumber}</td>
            <td className="border-b border-sage-100 px-3 py-3">{formatLoanDate(row.dueDate)}</td>
            <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(row.beginningBalance)}</td>
            <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(row.payment)}</td>
            <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(row.principal)}</td>
            <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(row.interest)}</td>
            <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(row.extraPrincipal)}</td>
            <td className="border-b border-sage-100 px-3 py-3">{formatCurrency(row.endingBalance)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
