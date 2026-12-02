import Link from "next/link";
import TransactionAccountFilter from "@/components/transaction-account-filter";
import TransactionList, {
  type TransactionListItem,
  type TransactionPlannedLine,
} from "@/components/transaction-list";
import { safeDbMessage } from "@/lib/plaid/errors";
import { monthKeyFromTransactionDate } from "@/lib/plaid/review";
import { requireUser } from "@/lib/supabase/auth";

const PAGE_SIZE = 300;

type TransactionsPageProps = {
  searchParams: Promise<{ account?: string }>;
};

type AccountOption = {
  id: string;
  name: string;
  mask: string | null;
};

function categoryFrom(value: unknown): TransactionListItem["category"] {
  if (!value || typeof value !== "object") {
    return null;
  }
  const record = value as { primary?: unknown; detailed?: unknown };
  return {
    primary: typeof record.primary === "string" ? record.primary : null,
    detailed: typeof record.detailed === "string" ? record.detailed : null,
  };
}

export default async function TransactionsPage({ searchParams }: TransactionsPageProps) {
  const { supabase, user } = await requireUser();
  const params = await searchParams;
  const requestedAccountId = params.account?.trim() || null;

  const { data: accountRows, error: accountsError } = await supabase
    .from("financial_accounts")
    .select("id, name, mask")
    .eq("user_id", user.id)
    .eq("source", "plaid")
    .order("name", { ascending: true });

  if (accountsError) {
    throw new Error(safeDbMessage(accountsError.message, "Bank accounts could not be loaded."));
  }

  const accounts = (accountRows ?? []) as AccountOption[];
  const selectedAccount = accounts.some((account) => account.id === requestedAccountId)
    ? requestedAccountId
    : null;
  const accountNames = new Map(accounts.map((account) => [account.id, account.name]));

  let transactionQuery = supabase
    .from("imported_transactions")
    .select(
      "id, transaction_date, merchant_name, original_description, amount, iso_currency_code, provider_lifecycle, provider_personal_finance_category, financial_account_id, review_status, category_id",
    )
    .eq("user_id", user.id)
    .neq("provider_lifecycle", "removed")
    .is("superseded_by_imported_transaction_id", null)
    .order("transaction_date", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_SIZE);

  if (selectedAccount) {
    transactionQuery = transactionQuery.eq("financial_account_id", selectedAccount);
  }

  const { data: transactionRows, error: transactionsError } = await transactionQuery;
  if (transactionsError) {
    throw new Error(safeDbMessage(transactionsError.message, "Transactions could not be loaded."));
  }

  const transactions: TransactionListItem[] = (transactionRows ?? []).flatMap((row) => {
    const record = row as {
      id?: string;
      transaction_date?: string;
      merchant_name?: string | null;
      original_description?: string;
      amount?: number | string;
      iso_currency_code?: string;
      provider_lifecycle?: string;
      provider_personal_finance_category?: unknown;
      financial_account_id?: string;
      review_status?: string;
      category_id?: string | null;
    };
    if (!record.id || !record.transaction_date || !record.financial_account_id) {
      return [];
    }
    const amount = Number(record.amount);
    if (!Number.isFinite(amount)) {
      return [];
    }
    return [
      {
        id: record.id,
        date: record.transaction_date,
        merchantName: record.merchant_name ?? null,
        description: record.original_description || "Transaction",
        amount,
        currencyCode: record.iso_currency_code || "USD",
        accountName: accountNames.get(record.financial_account_id) ?? "Account",
        pending: record.provider_lifecycle === "pending",
        category: categoryFrom(record.provider_personal_finance_category),
        reviewStatus: record.review_status,
        categoryId: record.category_id ?? null,
        appliedLineId: null,
      },
    ];
  });

  const reviewedIds = transactions
    .filter((transaction) =>
      transaction.reviewStatus === "committed" ||
      transaction.reviewStatus === "categorized" ||
      transaction.reviewStatus === "matched",
    )
    .map((transaction) => transaction.id);
  const months = [
    ...new Set(
      transactions.flatMap((transaction) => {
        try {
          return [monthKeyFromTransactionDate(transaction.date)];
        } catch {
          return [];
        }
      }),
    ),
  ];
  let plannedLines: TransactionPlannedLine[] = [];
  if (months.length > 0) {
    const { data: budgets } = await supabase
      .from("budgets")
      .select("id, month")
      .eq("user_id", user.id)
      .in("month", months);
    const budgetRows = (budgets ?? []) as { id: string; month: string }[];
    const monthByBudget = new Map(budgetRows.map((budget) => [budget.id, budget.month]));
    if (budgetRows.length > 0) {
      const { data: lines } = await supabase
        .from("budget_items")
        .select("id, budget_id, name, category, type, loan_id, source")
        .eq("user_id", user.id)
        .in(
          "budget_id",
          budgetRows.map((budget) => budget.id),
        );
      plannedLines = ((lines ?? []) as Record<string, unknown>[]).flatMap((line) => {
        if (typeof line.id !== "string" || line.source === "bank_import" || line.type === "savings" || line.loan_id) {
          return [];
        }
        const month = typeof line.budget_id === "string" ? monthByBudget.get(line.budget_id) : undefined;
        if (!month || typeof line.name !== "string" || typeof line.category !== "string") {
          return [];
        }
        return [{ id: line.id, name: line.name, category: line.category, month }];
      });
    }
  }
  if (reviewedIds.length > 0 && plannedLines.length > 0) {
    const plannedIds = new Set(plannedLines.map((line) => line.id));
    const { data: linkRows } = await supabase
      .from("imported_transaction_ledger_links")
      .select("imported_transaction_id, budget_item_id")
      .eq("user_id", user.id)
      .eq("link_kind", "commit_single")
      .in("imported_transaction_id", reviewedIds);
    const appliedByImport = new Map<string, string>();
    for (const row of (linkRows ?? []) as { imported_transaction_id?: string; budget_item_id?: string }[]) {
      if (row.imported_transaction_id && row.budget_item_id && plannedIds.has(row.budget_item_id)) {
        appliedByImport.set(row.imported_transaction_id, row.budget_item_id);
      }
    }
    for (const transaction of transactions) {
      transaction.appliedLineId = appliedByImport.get(transaction.id) ?? null;
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-rosie-500">Bank activity</p>
          <h1 className="mt-1 text-3xl font-bold text-sage-700">Transactions</h1>
          <p className="mt-2 max-w-xl text-sage-600">
            Imported from Plaid. Reviewed charges can be moved onto a planned budget line from here.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/dashboard/transactions/review"
            className="w-fit rounded-full bg-rosie-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-rosie-600"
          >
            To review
          </Link>
          <Link
            href="/dashboard/accounts"
            className="w-fit rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50"
          >
            Accounts
          </Link>
        </div>
      </div>

      <div className="rounded-2xl border border-sage-100 bg-white p-4 shadow-sm sm:p-5">
        <TransactionAccountFilter accounts={accounts} selectedAccountId={selectedAccount} />
      </div>

      <TransactionList transactions={transactions} plannedLines={plannedLines} />

      {transactions.length === PAGE_SIZE ? (
        <p className="text-sm text-sage-600">Showing the latest {PAGE_SIZE} transactions.</p>
      ) : null}
    </div>
  );
}
