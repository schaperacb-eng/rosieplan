"use client";

import { formatCurrency } from "@/lib/budget/utils";
import type { CategorySummaryRow } from "@/lib/types/budget";

type CategoryBarChartProps = {
  title: string;
  rows: CategorySummaryRow[];
  isIncome: boolean;
  emptyMessage: string;
};

export default function CategoryBarChart({
  title,
  rows,
  isIncome,
  emptyMessage,
}: CategoryBarChartProps) {
  const chartRows = [...rows]
    .filter((row) => row.budgetedAmount > 0 || row.actualAmount > 0)
    .sort((left, right) => right.actualAmount - left.actualAmount);

  const scaleMax = chartRows.reduce(
    (max, row) => Math.max(max, row.budgetedAmount, row.actualAmount),
    0,
  );

  return (
    <section className="rounded-2xl border border-sage-100 bg-white shadow-sm">
      <div className="border-b border-sage-100 px-6 py-4">
        <h3 className="text-lg font-semibold text-sage-700">{title}</h3>
      </div>

      {chartRows.length === 0 || scaleMax <= 0 ? (
        <p className="px-6 py-12 text-center text-sm text-sage-600">{emptyMessage}</p>
      ) : (
        <div className="space-y-5 p-4 sm:p-6">
          {chartRows.map((row) => (
            <CategoryBarChartRow
              key={row.category}
              row={row}
              scaleMax={scaleMax}
              isIncome={isIncome}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function CategoryBarChartRow({
  row,
  scaleMax,
  isIncome,
}: {
  row: CategorySummaryRow;
  scaleMax: number;
  isIncome: boolean;
}) {
  const budgetWidth = scaleMax > 0 ? (row.budgetedAmount / scaleMax) * 100 : 0;
  const actualWidth = scaleMax > 0 ? (row.actualAmount / scaleMax) * 100 : 0;
  const actualBarClassName = isIncome ? "bg-sage-500" : "bg-rosie-500";

  return (
    <article className="rounded-xl border border-sage-100 bg-cream/20 p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h4 className="font-medium text-sage-700">{row.category}</h4>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-sage-600">Budget</dt>
              <dd className="font-medium text-sage-700">
                {formatCurrency(row.budgetedAmount)}
              </dd>
            </div>
            <div>
              <dt className="text-sage-600">Actual</dt>
              <dd className="font-medium text-sage-700">
                {formatCurrency(row.actualAmount)}
              </dd>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <dt className="text-sage-600">Variance</dt>
              <dd
                className={`font-semibold ${
                  row.isFavorable ? "text-sage-600" : "text-rosie-600"
                }`}
              >
                {formatCurrency(row.variance)}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <div>
          <div className="mb-1 flex items-center justify-between text-xs text-sage-600">
            <span>Budget Amount</span>
            <span>{formatCurrency(row.budgetedAmount)}</span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-sage-100/70">
            <div
              className="h-full rounded-full bg-sage-200"
              style={{ width: `${budgetWidth}%` }}
            />
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs text-sage-600">
            <span>Actual Amount</span>
            <span>{formatCurrency(row.actualAmount)}</span>
          </div>
          <div className="relative h-3 overflow-hidden rounded-full bg-sage-100/40">
            <div
              className={`absolute inset-y-0 left-0 rounded-full ${actualBarClassName}`}
              style={{ width: `${actualWidth}%` }}
            />
          </div>
        </div>
      </div>
    </article>
  );
}
