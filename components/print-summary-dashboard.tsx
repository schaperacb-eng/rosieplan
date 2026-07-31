"use client";

import {
  buildPrintSummary,
  formatCurrency,
  formatMonthLabel,
  shiftMonthKey,
} from "@/lib/budget/utils";
import type {
  Budget,
  BudgetItem,
  PrintExpenseCategoryRow,
  PrintLoanPaymentRow,
  PrintSummaryOverview,
} from "@/lib/types/budget";
import type { LoanPayment } from "@/lib/types/loan";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

type PrintSummaryDashboardProps = {
  monthKey: string;
  budget: Budget | null;
  items: BudgetItem[];
  loanPayments: Array<LoanPayment & { loan_name?: string }>;
};

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600";

export default function PrintSummaryDashboard({
  monthKey,
  budget,
  items,
  loanPayments,
}: PrintSummaryDashboardProps) {
  const router = useRouter();
  const [notes, setNotes] = useState("");

  const printSummary = useMemo(() => {
    if (!budget) {
      return null;
    }

    return buildPrintSummary(Number(budget.beginning_balance), items, loanPayments);
  }, [budget, items, loanPayments]);

  const monthLabel = formatMonthLabel(monthKey);
  const previousMonthKey = shiftMonthKey(monthKey, -1);
  const nextMonthKey = shiftMonthKey(monthKey, 1);

  const goToMonth = (targetMonth: string) => {
    router.push(`/dashboard/print?month=${targetMonth}`);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="print-summary-page mx-auto max-w-4xl">
      <div className="print-controls mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => goToMonth(previousMonthKey)}
            className={secondaryButtonClassName}
          >
            Previous month
          </button>
          <button
            type="button"
            onClick={() => goToMonth(nextMonthKey)}
            className={secondaryButtonClassName}
          >
            Next month
          </button>
        </div>
        <button type="button" onClick={handlePrint} className={primaryButtonClassName}>
          Print Summary
        </button>
      </div>

      <article className="print-report rounded-2xl border border-sage-100 bg-white p-6 shadow-sm sm:p-10 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="border-b border-sage-100 pb-6 print:border-sage-200">
          <p className="text-2xl font-semibold tracking-tight text-sage-700">
            Rosie<span className="text-rosie-500">Plan</span>
          </p>
          <h1 className="mt-4 text-3xl font-bold text-sage-700">Monthly Budget Summary</h1>
          <p className="mt-2 text-lg text-sage-600">{monthLabel}</p>
          <p className="mt-1 text-sm text-sage-500">
            A clear view of where our money went
          </p>
        </header>

        {!budget ? (
          <section className="py-12 text-center">
            <h2 className="text-lg font-semibold text-sage-700">No budget for this month</h2>
            <p className="mt-2 text-sage-600">
              Create a budget on the Budget page for {monthLabel}, then return here to
              print your summary.
            </p>
          </section>
        ) : items.length === 0 ? (
          <section className="py-12 text-center">
            <h2 className="text-lg font-semibold text-sage-700">No budget items yet</h2>
            <p className="mt-2 text-sage-600">
              Add transactions to your {monthLabel} ledger to generate a printable
              category summary.
            </p>
          </section>
        ) : printSummary ? (
          <div className="space-y-8 pt-8">
            <OverviewCards overview={printSummary.overview} />

            <section>
              <h2 className="text-xl font-semibold text-sage-700">Expense Categories</h2>
              <p className="mt-1 text-sm text-sage-600">
                Grouped by category, using the same totals as your ledger category summary.
              </p>
              {printSummary.expenseCategories.length === 0 ? (
                <p className="mt-4 text-sm text-sage-600">
                  No expense categories to display for this month.
                </p>
              ) : (
                <CategoryTable
                  rows={printSummary.expenseCategories}
                  totals={printSummary.expenseTotals}
                />
              )}
            </section>

            {printSummary.loanPayments.length > 0 && (
              <section>
                <h2 className="text-xl font-semibold text-sage-700">Debt Payments</h2>
                <p className="mt-1 text-sm text-sage-600">
                  Additional detail for connected debt payments this month. Budget
                  expenses still include the full payment amount.
                </p>
                <div className="print-category-table mt-4 overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                    <thead className="print-category-table-head text-sage-600">
                      <tr>
                        {[
                          "Debt",
                          "Total Payment",
                          "Principal",
                          "Interest",
                          "Extra Principal",
                          "Ending Balance",
                        ].map((heading) => (
                          <th
                            key={heading}
                            className="border-b border-sage-200 px-3 py-3 font-semibold"
                          >
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {printSummary.loanPayments.map((payment, index) => (
                        <tr
                          key={`${payment.loanName}-${index}`}
                          className={index % 2 === 0 ? "bg-white" : "bg-cream/45"}
                        >
                          <td className="border-b border-sage-100 px-3 py-3">{payment.loanName}</td>
                          <td className="border-b border-sage-100 px-3 py-3 text-right">{formatCurrency(payment.totalPayment)}</td>
                          <td className="border-b border-sage-100 px-3 py-3 text-right">{formatCurrency(payment.principal)}</td>
                          <td className="border-b border-sage-100 px-3 py-3 text-right">{formatCurrency(payment.interest)}</td>
                          <td className="border-b border-sage-100 px-3 py-3 text-right">{formatCurrency(payment.extraPrincipal)}</td>
                          <td className="border-b border-sage-100 px-3 py-3 text-right">{formatCurrency(payment.endingBalance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <section className="print-notes">
              <h2 className="text-xl font-semibold text-sage-700">Notes</h2>
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                rows={4}
                placeholder='Optional note before printing, e.g. "Dining out was higher because of vacation."'
                className="print-notes-input mt-3 w-full rounded-xl border border-sage-200 bg-cream px-4 py-3 text-sm text-sage-700 outline-none transition-colors focus:border-rosie-400 focus:ring-2 focus:ring-rosie-100 print:border-sage-300 print:bg-white"
              />
              {notes.trim() && (
                <p className="print-notes-display mt-3 hidden whitespace-pre-wrap text-sm text-sage-700 print:block">
                  {notes}
                </p>
              )}
            </section>
          </div>
        ) : null}
      </article>
    </div>
  );
}

function OverviewCards({ overview }: { overview: PrintSummaryOverview }) {
  const cards = [
    { label: "Beginning Balance", value: overview.beginningBalance },
    { label: "Budgeted Income", value: overview.budgetedIncome },
    { label: "Budgeted Expenses", value: overview.budgetedExpenses },
    { label: "Projected Ending Balance", value: overview.projectedEndingBalance },
    { label: "Actual Income", value: overview.actualIncome },
    { label: "Actual Expenses", value: overview.actualExpenses },
    { label: "Actual Ending Balance", value: overview.actualEndingBalance },
  ];

  return (
    <section className="print-summary-cards">
      <h2 className="text-xl font-semibold text-sage-700">Financial Overview</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <div
            key={card.label}
            className="print-summary-card rounded-xl border border-sage-100 bg-cream/40 px-4 py-3 print:border-sage-200 print:bg-white"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-sage-600">
              {card.label}
            </p>
            <p
              className={`mt-1 text-lg font-bold ${
                card.value < 0 ? "text-rosie-600" : "text-sage-700"
              }`}
            >
              {formatCurrency(card.value)}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

function CategoryTable({
  rows,
  totals,
}: {
  rows: PrintExpenseCategoryRow[];
  totals: PrintExpenseCategoryRow;
}) {
  return (
    <div className="print-category-table mt-4 overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        <thead className="print-category-table-head text-sage-600">
          <tr>
            <th className="border-b border-sage-200 px-3 py-3 font-semibold">Category</th>
            <th className="border-b border-sage-200 px-3 py-3 text-right font-semibold">
              Budget
            </th>
            <th className="border-b border-sage-200 px-3 py-3 text-right font-semibold">
              Actual
            </th>
            <th className="border-b border-sage-200 px-3 py-3 text-right font-semibold">
              Difference
            </th>
            <th className="border-b border-sage-200 px-3 py-3 text-right font-semibold">
              Percent Used
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <CategoryTableRow key={row.category} row={row} />
          ))}
          <CategoryTableRow row={totals} isTotal />
        </tbody>
      </table>
    </div>
  );
}

function CategoryTableRow({
  row,
  isTotal = false,
}: {
  row: PrintExpenseCategoryRow;
  isTotal?: boolean;
}) {
  const percentLabel =
    row.percentUsed === null ? "—" : `${row.percentUsed.toFixed(0)}%`;
  const barWidth =
    row.percentUsed === null ? 0 : Math.min(row.percentUsed, 100);

  return (
    <tr
      className={`print-category-row ${
        isTotal ? "font-semibold text-sage-700" : "text-sage-700"
      }`}
    >
      <td className="border-b border-sage-100 px-3 py-3">
        <div className="font-medium">{row.category}</div>
        {!isTotal && row.budget > 0 && (
          <div className="mt-2 h-1.5 w-full max-w-[12rem] overflow-hidden rounded-full bg-sage-100 print-category-bar-track">
            <div
              className={`h-full rounded-full print-category-bar ${
                row.isUnderBudget ? "bg-sage-400" : "bg-rosie-400"
              }`}
              style={{ width: `${barWidth}%` }}
            />
          </div>
        )}
      </td>
      <td className="border-b border-sage-100 px-3 py-3 text-right">
        {formatCurrency(row.budget)}
      </td>
      <td className="border-b border-sage-100 px-3 py-3 text-right">
        {formatCurrency(row.actual)}
      </td>
      <td
        className={`border-b border-sage-100 px-3 py-3 text-right font-medium ${
          row.difference >= 0 ? "text-sage-600" : "text-rosie-600"
        }`}
      >
        {formatCurrency(row.difference)}
      </td>
      <td
        className={`border-b border-sage-100 px-3 py-3 text-right ${
          row.percentUsed === null
            ? "text-sage-400"
            : row.isUnderBudget
              ? "text-sage-600"
              : "text-rosie-600"
        }`}
      >
        {percentLabel}
      </td>
    </tr>
  );
}
