import Link from "next/link";
import ReviewInbox, {
  type ReviewCategory,
  type ReviewInboxItem,
  type ReviewPlannedLine,
} from "@/components/review-inbox";
import { formatPlaidCategory } from "@/lib/plaid/display";
import { monthKeyFromTransactionDate } from "@/lib/plaid/review";
import { loadManualActuals } from "@/lib/plaid/commit-review";
import type { PlannedBudgetLine } from "@/lib/plaid/review";
import { requireUser } from "@/lib/supabase/auth";

type ReviewPageProps = {
  searchParams: Promise<{ view?: string }>;
};

const IMPORT_COLUMNS =
  "id, amount, iso_currency_code, transaction_date, merchant_name, original_description, provider_lifecycle, review_status, category_id, auto_assigned, provider_personal_finance_category, financial_account_id, superseded_by_imported_transaction_id";

export default async function ReviewPage({ searchParams }: ReviewPageProps) {
  const { supabase, user } = await requireUser();
  const params = await searchParams;
  const mode = params.view === "assigned" ? "assigned" : "inbox";

  let query = supabase
    .from("imported_transactions")
    .select(IMPORT_COLUMNS)
    .eq("user_id", user.id)
    .neq("provider_lifecycle", "removed")
    .is("superseded_by_imported_transaction_id", null)
    .order("transaction_date", { ascending: false })
    .limit(200);

  query =
    mode === "inbox"
      ? query.eq("review_status", "unreviewed")
      : query.in("review_status", ["categorized", "committed", "excluded", "transfer", "matched"]);

  const [{ data: importRows, error: importError }, { data: categoryRows }, { data: accountRows }] =
    await Promise.all([
      query,
      supabase.from("categories").select("id, name, category_type").eq("user_id", user.id).order("name"),
      supabase.from("financial_accounts").select("id, name").eq("user_id", user.id),
    ]);

  if (importError) {
    throw new Error(importError.message);
  }

  const accounts = new Map(
    ((accountRows ?? []) as { id: string; name: string }[]).map((account) => [account.id, account.name]),
  );
  const categories = ((categoryRows ?? []) as { id: string; name: string; category_type: string }[]).map(
    (category): ReviewCategory => ({
      id: category.id,
      name: category.name,
      categoryType:
        category.category_type === "income" || category.category_type === "both"
          ? category.category_type
          : "expense",
    }),
  );
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));

  const items: ReviewInboxItem[] = ((importRows ?? []) as Record<string, unknown>[]).flatMap((row) => {
    if (typeof row.id !== "string" || typeof row.transaction_date !== "string") {
      return [];
    }
    const amount = Number(row.amount);
    if (!Number.isFinite(amount)) {
      return [];
    }
    const suggestionSource =
      row.provider_personal_finance_category && typeof row.provider_personal_finance_category === "object"
        ? (row.provider_personal_finance_category as { primary?: string | null; detailed?: string | null })
        : null;
    return [
      {
        id: row.id,
        merchantName: typeof row.merchant_name === "string" ? row.merchant_name : null,
        description: typeof row.original_description === "string" ? row.original_description : "Transaction",
        date: row.transaction_date,
        accountName:
          typeof row.financial_account_id === "string"
            ? (accounts.get(row.financial_account_id) ?? "Account")
            : "Account",
        storedAmount: amount,
        currencyCode: typeof row.iso_currency_code === "string" ? row.iso_currency_code : "USD",
        pending: row.provider_lifecycle === "pending",
        suggestion: formatPlaidCategory(suggestionSource),
        autoAssigned: Boolean(row.auto_assigned),
        reviewStatus: typeof row.review_status === "string" ? row.review_status : "unreviewed",
        categoryId: typeof row.category_id === "string" ? row.category_id : null,
        categoryName:
          typeof row.category_id === "string" ? (categoryNames.get(row.category_id) ?? null) : null,
        appliedLineId: null,
      },
    ];
  });

  const months = [
    ...new Set(
      items.flatMap((item) => {
        try {
          return [monthKeyFromTransactionDate(item.date)];
        } catch {
          return [];
        }
      }),
    ),
  ];
  let plannedLines: ReviewPlannedLine[] = [];
  let manualSource: PlannedBudgetLine[] = [];
  if (months.length > 0) {
    const { data: budgets } = await supabase
      .from("budgets")
      .select("id, month")
      .eq("user_id", user.id)
      .in("month", months);
    const budgetIds = ((budgets ?? []) as { id: string; month: string }[]).map((budget) => budget.id);
    const monthByBudget = new Map(
      ((budgets ?? []) as { id: string; month: string }[]).map((budget) => [budget.id, budget.month]),
    );
    if (budgetIds.length > 0) {
      const { data: lines } = await supabase
        .from("budget_items")
        .select("id, budget_id, name, category, type, budget_amount, actual_amount, loan_id, source")
        .eq("user_id", user.id)
        .in("budget_id", budgetIds);
      const parsed = ((lines ?? []) as Record<string, unknown>[]).flatMap((line) => {
        if (typeof line.id !== "string" || typeof line.budget_id !== "string" || line.source === "bank_import") {
          return [];
        }
        const month = monthByBudget.get(line.budget_id);
        if (!month || typeof line.name !== "string" || typeof line.category !== "string") {
          return [];
        }
        return [
          {
            id: line.id,
            name: line.name,
            category: line.category,
            type: typeof line.type === "string" ? line.type : "expense",
            budgetAmount: Number(line.budget_amount ?? 0),
            actualAmount: line.actual_amount == null ? null : Number(line.actual_amount),
            loanId: typeof line.loan_id === "string" ? line.loan_id : null,
            month,
          },
        ];
      });
      manualSource = parsed;
      plannedLines = parsed.map((line) => ({
        id: line.id,
        name: line.name,
        category: line.category,
        month: line.month,
        actualAmount: line.actualAmount,
        type: line.type,
        loanId: line.loanId,
      }));
    }
  }

  const plannedIds = new Set(plannedLines.map((line) => line.id));
  if (items.length > 0 && plannedIds.size > 0) {
    const { data: linkRows } = await supabase
      .from("imported_transaction_ledger_links")
      .select("imported_transaction_id, budget_item_id")
      .eq("user_id", user.id)
      .eq("link_kind", "commit_single")
      .in(
        "imported_transaction_id",
        items.map((item) => item.id),
      );
    const appliedByImport = new Map<string, string>();
    for (const row of (linkRows ?? []) as { imported_transaction_id?: string; budget_item_id?: string }[]) {
      if (
        row.imported_transaction_id &&
        row.budget_item_id &&
        plannedIds.has(row.budget_item_id)
      ) {
        appliedByImport.set(row.imported_transaction_id, row.budget_item_id);
      }
    }
    for (const item of items) {
      item.appliedLineId = appliedByImport.get(item.id) ?? null;
    }
  }

  const manualActuals = await loadManualActuals(manualSource);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-rosie-500">Bank activity</p>
        <h1 className="mt-1 text-3xl font-bold text-sage-700">To review</h1>
        <p className="mt-2 max-w-xl text-sage-600">
          Give each bank transaction a category. It counts as actual spending right away, including while it
          is still pending. Leave “Apply to a planned line” empty to keep its own budget row. Pick a planned
          line to add the charge onto that line instead.
        </p>
      </div>
      <div className="flex gap-2">
        <Link
          href="/dashboard/transactions/review"
          className={`rounded-full px-4 py-2 text-sm font-medium ${
            mode === "inbox" ? "bg-rosie-100 text-rosie-600" : "border border-sage-200 bg-white text-sage-700"
          }`}
        >
          To review
        </Link>
        <Link
          href="/dashboard/transactions/review?view=assigned"
          className={`rounded-full px-4 py-2 text-sm font-medium ${
            mode === "assigned" ? "bg-rosie-100 text-rosie-600" : "border border-sage-200 bg-white text-sage-700"
          }`}
        >
          Assigned
        </Link>
        <Link
          href="/dashboard/transactions"
          className="rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700"
        >
          All
        </Link>
      </div>
      <ReviewInbox
        mode={mode}
        items={items}
        categories={categories}
        plannedLines={plannedLines}
        manualActuals={manualActuals}
      />
    </div>
  );
}
