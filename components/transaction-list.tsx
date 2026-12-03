import TransactionLineApply, { type ApplyLineOption } from "@/components/transaction-line-apply";
import {
  amountToneClass,
  displayTransactionAmount,
  formatMoney,
  formatPlaidCategory,
  formatTransactionDate,
} from "@/lib/plaid/display";
import { monthKeyFromTransactionDate } from "@/lib/plaid/review";

export type TransactionListItem = {
  id: string;
  date: string;
  merchantName: string | null;
  description: string;
  amount: number;
  currencyCode: string;
  accountName: string;
  pending: boolean;
  category: { primary?: string | null; detailed?: string | null } | null;
  reviewStatus?: string;
  categoryId?: string | null;
  appliedLineId?: string | null;
};

export type TransactionPlannedLine = ApplyLineOption & { month: string };

export default function TransactionList({
  transactions,
  plannedLines = [],
}: {
  transactions: TransactionListItem[];
  plannedLines?: TransactionPlannedLine[];
}) {
  if (transactions.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-sage-200 bg-white p-8 text-center shadow-sm">
        <h2 className="text-lg font-semibold text-sage-700">No transactions yet</h2>
        <p className="mt-2 text-sage-600">
          Use Sync now on Accounts after linking a bank. Spending shows as negative. Money in
          shows as positive.
        </p>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-sage-100 bg-white shadow-sm">
      <ul className="divide-y divide-sage-100">
        {transactions.map((transaction) => {
          const title = transaction.merchantName || transaction.description;
          const category = formatPlaidCategory(transaction.category);
          const shownAmount = displayTransactionAmount(transaction.amount);
          return (
            <li
              key={transaction.id}
              className="flex flex-col gap-2 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-6"
            >
              <div className="min-w-0">
                <p className="break-words font-medium text-sage-700">{title}</p>
                <p className="mt-1 break-words text-sm text-sage-600">
                  {formatTransactionDate(transaction.date)} · {transaction.accountName}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-sage-600">
                  {category ? <span>{category}</span> : <span>Uncategorized</span>}
                  {transaction.pending ? (
                    <span className="rounded-full bg-cream-dark px-2.5 py-0.5 text-xs font-medium text-sage-700">
                      Pending
                    </span>
                  ) : null}
                </p>
                {transaction.reviewStatus === "committed" ||
                transaction.reviewStatus === "categorized" ||
                transaction.reviewStatus === "matched" ? (
                  <TransactionLineApply
                    transactionId={transaction.id}
                    categoryId={transaction.categoryId ?? null}
                    appliedLineId={transaction.appliedLineId ?? null}
                    lines={plannedLines.filter(
                      (line) => line.month === monthKeyFromTransactionDate(transaction.date),
                    )}
                  />
                ) : null}
              </div>
              <p className={`shrink-0 text-base sm:text-right ${amountToneClass(shownAmount)}`}>
                {formatMoney(shownAmount, transaction.currencyCode)}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
