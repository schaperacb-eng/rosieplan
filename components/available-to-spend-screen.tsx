import {
  spendBarPercent,
  type AvailableToSpendSummary,
  type SpendCategoryProgress,
} from "@/lib/budget/available-to-spend";
import {
  formatCurrency,
  formatMonthLabel,
  shiftMonthKey,
} from "@/lib/budget/utils";
import Link from "next/link";

type AvailableToSpendScreenProps = {
  monthKey: string;
  hasBudget: boolean;
  summary: AvailableToSpendSummary;
};

const secondaryButtonClassName =
  "inline-flex flex-1 items-center justify-center rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50";

const primaryButtonClassName =
  "inline-flex w-full items-center justify-center rounded-full bg-rosie-500 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-rosie-600";

export default function AvailableToSpendScreen({
  monthKey,
  hasBudget,
  summary,
}: AvailableToSpendScreenProps) {
  const monthLabel = formatMonthLabel(monthKey);
  const previousMonth = shiftMonthKey(monthKey, -1);
  const nextMonth = shiftMonthKey(monthKey, 1);

  return (
    <div className="mx-auto flex w-full max-w-lg min-w-0 flex-col gap-4">
      <div className="flex gap-2">
        <Link
          href={`/dashboard/home?month=${previousMonth}`}
          className={secondaryButtonClassName}
          aria-label={`Previous month, ${formatMonthLabel(previousMonth)}`}
        >
          Previous
        </Link>
        <Link
          href={`/dashboard/home?month=${nextMonth}`}
          className={secondaryButtonClassName}
          aria-label={`Next month, ${formatMonthLabel(nextMonth)}`}
        >
          Next
        </Link>
      </div>

      {hasBudget ? (
        <>
          <SpendHero monthLabel={monthLabel} summary={summary} />
          <CategoryProgressCard categories={summary.categories} />
        </>
      ) : (
        <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm">
          <p className="text-sm font-medium text-rosie-500">Available to Spend</p>
          <h1 className="mt-1 text-2xl font-bold text-sage-700">{monthLabel}</h1>
          <p className="mt-3 text-sage-600">
            Create this month&apos;s ledger to see what you can still spend.
          </p>
        </section>
      )}

      <Link
        href={`/dashboard?month=${monthKey}`}
        className={primaryButtonClassName}
      >
        {hasBudget ? "Open budget" : "Create ledger"}
      </Link>
    </div>
  );
}

function SpendHero({
  monthLabel,
  summary,
}: {
  monthLabel: string;
  summary: AvailableToSpendSummary;
}) {
  const amountClassName =
    summary.available < 0 ? "text-rosie-600" : "text-sage-700";
  const barPercent = spendBarPercent(summary.progress, summary.isOverBudget);
  const fillClassName = summary.isOverBudget ? "bg-rosie-400" : "bg-sage-400";

  return (
    <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm">
      <p className="text-sm font-medium text-rosie-500">Available to Spend</p>
      <h1 className="mt-1 text-base font-medium text-sage-600">{monthLabel}</h1>
      <p
        className={`mt-4 text-4xl font-bold tracking-tight tabular-nums sm:text-5xl ${amountClassName}`}
      >
        {formatCurrency(summary.available)}
      </p>
      <p className="mt-2 text-sm text-sage-600">
        {summary.isOverBudget
          ? "Over this month's bills and spending"
          : "Left in this month's bills and spending"}
      </p>

      <div className="mt-6">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span className="text-sage-600">Spent</span>
          <span className="text-right font-medium text-sage-700 tabular-nums">
            {formatCurrency(summary.spent)} of {formatCurrency(summary.planned)}
          </span>
        </div>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-sage-100"
          role="progressbar"
          aria-label="Spent versus planned"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(barPercent)}
          aria-valuetext={`${formatCurrency(summary.spent)} of ${formatCurrency(summary.planned)} planned`}
        >
          <div
            className={`h-full rounded-full ${fillClassName}`}
            style={{ width: `${barPercent}%` }}
          />
        </div>
      </div>
    </section>
  );
}

function CategoryProgressCard({
  categories,
}: {
  categories: SpendCategoryProgress[];
}) {
  return (
    <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-sage-700">Top categories</h2>
      {categories.length === 0 ? (
        <p className="mt-3 text-sm text-sage-600">
          Add a bill or expense to this month and it will show up here.
        </p>
      ) : (
        <ul className="mt-4 space-y-5">
          {categories.map((category) => (
            <CategoryProgressRow key={category.category} category={category} />
          ))}
        </ul>
      )}
    </section>
  );
}

function CategoryProgressRow({ category }: { category: SpendCategoryProgress }) {
  const barPercent = spendBarPercent(category.progress, category.isOverBudget);
  const fillClassName = category.isOverBudget ? "bg-rosie-400" : "bg-sage-400";
  const remainingLabel = category.isOverBudget
    ? `${formatCurrency(category.spent - category.planned)} over`
    : `${formatCurrency(category.remaining)} left`;

  return (
    <li>
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 break-words font-medium text-sage-700">
          {category.category}
        </p>
        <p
          className={`shrink-0 text-sm font-medium tabular-nums ${
            category.isOverBudget ? "text-rosie-600" : "text-sage-600"
          }`}
        >
          {remainingLabel}
        </p>
      </div>
      <p className="mt-1 text-sm text-sage-500 tabular-nums">
        {formatCurrency(category.spent)} of {formatCurrency(category.planned)}
      </p>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-sage-100"
        role="progressbar"
        aria-label={`${category.category} spent versus planned`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(barPercent)}
      >
        <div
          className={`h-full rounded-full ${fillClassName}`}
          style={{ width: `${barPercent}%` }}
        />
      </div>
    </li>
  );
}
