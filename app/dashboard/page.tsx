import BudgetDashboard from "@/components/budget-dashboard";
import { normalizeLoan } from "@/lib/loans/calculations";
import { parseMonthKey } from "@/lib/budget/utils";
import type { Budget, BudgetItem } from "@/lib/types/budget";
import type { Category } from "@/lib/types/category";
import type { Loan } from "@/lib/types/loan";
import type { SavingsAccount } from "@/lib/types/savings";
import { loadLinkedSpendForItems } from "@/lib/plaid/commit-review";
import { requireUser } from "@/lib/supabase/auth";

type DashboardPageProps = {
  searchParams: Promise<{ month?: string }>;
};

async function loadPendingBudgetItemIds(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  userId: string,
  items: Array<BudgetItem & { imported_transaction_id?: string | null }>,
): Promise<string[]> {
  const importIds = items.flatMap((item) =>
    typeof item.imported_transaction_id === "string" ? [item.imported_transaction_id] : [],
  );
  if (importIds.length === 0) {
    return [];
  }
  const { data, error } = await supabase
    .from("imported_transactions")
    .select("id")
    .eq("user_id", userId)
    .eq("provider_lifecycle", "pending")
    .in("id", importIds);
  if (error || !data) {
    return [];
  }
  const pendingImports = new Set(
    data.flatMap((row) => (typeof row.id === "string" ? [row.id] : [])),
  );
  return items.flatMap((item) =>
    typeof item.imported_transaction_id === "string" && pendingImports.has(item.imported_transaction_id)
      ? [item.id]
      : [],
  );
}

export default async function DashboardPage({ searchParams }: DashboardPageProps) {
  const { supabase, user } = await requireUser();
  const params = await searchParams;
  const monthKey = parseMonthKey(params.month);

  const [
    { data: budgetData, error: budgetError },
    { data: categoriesData, error: categoriesError },
    { data: savingsAccountsData, error: savingsAccountsError },
    { data: loansData, error: loansError },
  ] = await Promise.all([
    supabase
      .from("budgets")
      .select("*")
      .eq("user_id", user.id)
      .eq("month", monthKey)
      .maybeSingle(),
    supabase
      .from("categories")
      .select("*")
      .eq("user_id", user.id)
      .order("name", { ascending: true }),
    supabase
      .from("savings_accounts")
      .select("*")
      .eq("user_id", user.id)
      .order("name", { ascending: true }),
    supabase
      .from("loans")
      .select("*")
      .eq("user_id", user.id)
      .eq("status", "active")
      .order("name", { ascending: true }),
  ]);

  if (categoriesError) {
    throw new Error(categoriesError.message);
  }

  if (savingsAccountsError) {
    throw new Error(savingsAccountsError.message);
  }

  if (loansError) {
    throw new Error(loansError.message);
  }

  let items: BudgetItem[] = [];
  if (budgetData) {
    const { data: itemsData, error: itemsError } = await supabase
      .from("budget_items")
      .select("*")
      .eq("budget_id", budgetData.id)
      .eq("user_id", user.id)
      .order("transaction_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: true });

    if (itemsError) {
      throw new Error(itemsError.message);
    }

    items = (itemsData ?? []) as BudgetItem[];
  }

  const pendingItemIds = await loadPendingBudgetItemIds(
    supabase,
    user.id,
    items as Array<BudgetItem & { imported_transaction_id?: string | null }>,
  );

  const email = user.email ?? "your account";

  if (budgetError) {
    return (
      <div className="rounded-2xl border border-rosie-200 bg-rosie-50 p-6 text-rosie-700">
        <h2 className="text-lg font-semibold">Could not load your budget</h2>
        <p className="mt-2 text-sm">{budgetError.message}</p>
      </div>
    );
  }

  const activeLoans = (loansData ?? []).map((loan) =>
    normalizeLoan(loan as Record<string, unknown>),
  ) as Loan[];

  return (
    <BudgetDashboard
      monthKey={monthKey}
      budget={(budgetData as Budget | null) ?? null}
      items={items}
      categories={(categoriesData ?? []) as Category[]}
      savingsAccounts={(savingsAccountsData ?? []) as SavingsAccount[]}
      activeLoans={activeLoans}
      userEmail={email}
      pendingItemIds={pendingItemIds}
      linkedSpendByItemId={await loadLinkedSpendForItems(
        supabase,
        user.id,
        (items as Array<BudgetItem & { source?: string | null }>).map((item) => ({
          id: item.id,
          type: item.type,
          source: item.source ?? null,
        })),
      )}
    />
  );
}
