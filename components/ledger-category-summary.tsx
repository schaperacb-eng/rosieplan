"use client";

import CategoryBarChart from "@/components/category-bar-chart";
import { formatCurrency } from "@/lib/budget/utils";
import type {
  CategorySummary,
  CategorySummaryRow,
} from "@/lib/types/budget";
import { useSyncExternalStore } from "react";

type LedgerCategorySummaryProps = {
  summary: CategorySummary;
  monthLabel: string;
};

type CategorySummaryView = "chart" | "table" | "both";

const CATEGORY_SUMMARY_VIEW_KEY = "rosieplan-category-summary-view";

const categorySummaryViewListeners = new Set<() => void>();

function subscribeToCategorySummaryView(onStoreChange: () => void) {
  categorySummaryViewListeners.add(onStoreChange);
  return () => {
    categorySummaryViewListeners.delete(onStoreChange);
  };
}

function emitCategorySummaryViewChange() {
  for (const listener of categorySummaryViewListeners) {
    listener();
  }
}

function readCategorySummaryView(): CategorySummaryView {
  const stored = window.localStorage.getItem(CATEGORY_SUMMARY_VIEW_KEY);
  if (stored === "chart" || stored === "table" || stored === "both") {
    return stored;
  }
  return "both";
}

function getCategorySummaryViewServerSnapshot(): CategorySummaryView {
  return "both";
}

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50";

function CategorySummaryViewToggle({
  view,
  onChange,
}: {
  view: CategorySummaryView;
  onChange: (view: CategorySummaryView) => void;
}) {
  const options: { id: CategorySummaryView; label: string }[] = [
    { id: "chart", label: "Chart" },
    { id: "table", label: "Table" },
    { id: "both", label: "Both" },
  ];

  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          onClick={() => onChange(option.id)}
          className={`${secondaryButtonClassName} ${
            view === option.id ? "border-rosie-200 bg-rosie-50 text-rosie-600" : ""
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export default function LedgerCategorySummary({
  summary,
  monthLabel,
}: LedgerCategorySummaryProps) {
  const view = useSyncExternalStore(
    subscribeToCategorySummaryView,
    readCategorySummaryView,
    getCategorySummaryViewServerSnapshot,
  );

  const handleViewChange = (nextView: CategorySummaryView) => {
    window.localStorage.setItem(CATEGORY_SUMMARY_VIEW_KEY, nextView);
    emitCategorySummaryViewChange();
  };

  const hasItems =
    summary.income.rows.length > 0 || summary.expenses.rows.length > 0;

  if (!hasItems) {
    return (
      <section className="rounded-2xl border border-dashed border-sage-200 bg-white p-8 text-center shadow-sm">
        <h2 className="text-lg font-semibold text-sage-700">
          Ledger Category Summary
        </h2>
        <p className="mt-2 text-sage-600">
          Add ledger rows for {monthLabel} to see category totals here.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-sage-600">
          Compare budget and actual amounts by category for {monthLabel}.
        </p>
        <CategorySummaryViewToggle view={view} onChange={handleViewChange} />
      </div>

      <CategorySummarySection
        title="Income by Category"
        tableTitle="Income"
        section={summary.income}
        isIncome
        view={view}
        emptyMessage="No income categories for this month."
        chartEmptyMessage="No actual income recorded yet"
      />

      <CategorySummarySection
        title="Expenses by Category"
        tableTitle="Expenses"
        section={summary.expenses}
        isIncome={false}
        view={view}
        emptyMessage="No expense categories for this month."
        chartEmptyMessage="No actual expenses recorded yet"
      />

      <NetSummaryCards net={summary.net} />
    </div>
  );
}

function getPercentOfTotal(row: CategorySummaryRow, sectionTotal: number): number | null {
  if (sectionTotal <= 0 || row.actualAmount <= 0) {
    return null;
  }

  return (row.actualAmount / sectionTotal) * 100;
}

function CategorySummarySection({
  title,
  tableTitle,
  section,
  isIncome,
  view,
  emptyMessage,
  chartEmptyMessage,
}: {
  title: string;
  tableTitle: string;
  section: CategorySummary["income"];
  isIncome: boolean;
  view: CategorySummaryView;
  emptyMessage: string;
  chartEmptyMessage: string;
}) {
  const sectionActualTotal = section.totals.actualAmount;
  const showChart = view === "chart" || view === "both";
  const showTable = view === "table" || view === "both";

  if (section.rows.length === 0) {
    return (
      <section className="rounded-2xl border border-sage-100 bg-white shadow-sm">
        <div className="border-b border-sage-100 px-6 py-4">
          <h3 className="text-lg font-semibold text-sage-700">{title}</h3>
        </div>
        <p className="px-6 py-8 text-sm text-sage-600">{emptyMessage}</p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {showChart && (
        <CategoryBarChart
          title={title}
          rows={section.rows}
          isIncome={isIncome}
          emptyMessage={chartEmptyMessage}
        />
      )}

      {showTable && (
        <section className="rounded-2xl border border-sage-100 bg-white shadow-sm">
          <div className="border-b border-sage-100 px-6 py-4">
            <h3 className="text-lg font-semibold text-sage-700">{tableTitle} Summary</h3>
          </div>

          <div className="space-y-4 p-4 md:hidden">
            {section.rows.map((row) => (
              <CategorySummaryCard
                key={row.category}
                row={row}
                sectionActualTotal={sectionActualTotal}
              />
            ))}
            <CategorySummaryCard
              row={section.totals}
              sectionActualTotal={sectionActualTotal}
              isTotal
            />
          </div>

          <div className="hidden max-w-full overflow-x-auto md:block">
            <CategorySummaryTable
              rows={[...section.rows, section.totals]}
              sectionActualTotal={sectionActualTotal}
            />
          </div>
        </section>
      )}
    </div>
  );
}

function CategorySummaryTable({
  rows,
  sectionActualTotal,
}: {
  rows: CategorySummaryRow[];
  sectionActualTotal: number;
}) {
  return (
    <table className="min-w-[720px] w-full text-left text-sm">
      <thead className="border-b border-sage-100 bg-cream/60 text-sage-600">
        <tr>
          <th className="px-4 py-3 font-medium">Category</th>
          <th className="px-4 py-3 font-medium text-right">Budget</th>
          <th className="px-4 py-3 font-medium text-right">Actual</th>
          <th className="px-4 py-3 font-medium text-right">Difference</th>
          <th className="px-4 py-3 font-medium text-right">% of Total</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-sage-100">
        {rows.map((row, index) => (
          <CategorySummaryTableRow
            key={`${row.category}-${index}`}
            row={row}
            sectionActualTotal={sectionActualTotal}
            isTotal={index === rows.length - 1}
          />
        ))}
      </tbody>
    </table>
  );
}

function CategorySummaryTableRow({
  row,
  sectionActualTotal,
  isTotal,
}: {
  row: CategorySummaryRow;
  sectionActualTotal: number;
  isTotal: boolean;
}) {
  const percentOfTotal = getPercentOfTotal(row, sectionActualTotal);

  return (
    <tr className={isTotal ? "bg-cream/50 font-semibold text-sage-700" : "text-sage-700"}>
      <td className="px-4 py-3">{row.category}</td>
      <td className="px-4 py-3 text-right">{formatCurrency(row.budgetedAmount)}</td>
      <td className="px-4 py-3 text-right">{formatCurrency(row.actualAmount)}</td>
      <td
        className={`px-4 py-3 text-right font-medium ${
          row.isFavorable ? "text-sage-600" : "text-rosie-600"
        }`}
      >
        {formatCurrency(row.variance)}
      </td>
      <td className="px-4 py-3 text-right">
        {percentOfTotal === null ? "—" : `${percentOfTotal.toFixed(1)}%`}
      </td>
    </tr>
  );
}

function CategorySummaryCard({
  row,
  sectionActualTotal,
  isTotal = false,
}: {
  row: CategorySummaryRow;
  sectionActualTotal: number;
  isTotal?: boolean;
}) {
  const percentOfTotal = getPercentOfTotal(row, sectionActualTotal);

  return (
    <div
      className={`rounded-2xl border p-4 ${
        isTotal ? "border-sage-200 bg-cream/50" : "border-sage-100 bg-white"
      }`}
    >
      <p
        className={`text-sm ${
          isTotal ? "font-semibold text-sage-700" : "font-medium text-sage-700"
        }`}
      >
        {row.category}
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <SummaryMetric label="Budget" value={row.budgetedAmount} />
        <SummaryMetric label="Actual" value={row.actualAmount} />
        <div>
          <dt className="text-sage-600">Difference</dt>
          <dd
            className={`mt-1 font-semibold ${
              row.isFavorable ? "text-sage-600" : "text-rosie-600"
            }`}
          >
            {formatCurrency(row.variance)}
          </dd>
        </div>
        <div>
          <dt className="text-sage-600">% of Total</dt>
          <dd className="mt-1 font-medium text-sage-700">
            {percentOfTotal === null ? "—" : `${percentOfTotal.toFixed(1)}%`}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function SummaryMetric({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-sage-600">{label}</dt>
      <dd className="mt-1 font-medium text-sage-700">{formatCurrency(value)}</dd>
    </div>
  );
}

function NetSummaryCards({
  net,
}: {
  net: CategorySummary["net"];
}) {
  const cards = [
    { label: "Budgeted Net", value: net.budgetedNet },
    { label: "Actual Net", value: net.actualNet },
    { label: "Cleared Net", value: net.clearedNet },
    { label: "Remaining Projected Net", value: net.remainingProjectedNet },
  ];

  return (
    <section className="rounded-2xl border border-sage-100 bg-white shadow-sm">
      <div className="border-b border-sage-100 px-6 py-4">
        <h3 className="text-lg font-semibold text-sage-700">Net Summary</h3>
      </div>
      <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-sage-100 bg-cream/40 p-4"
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
      </div>
    </section>
  );
}
