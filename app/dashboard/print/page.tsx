import PrintSummaryDashboard from "@/components/print-summary-dashboard";
import { parseMonthKey } from "@/lib/budget/utils";
import { loadLinkedSpendForItems } from "@/lib/plaid/commit-review";
import { overlayLinkedSpend } from "@/lib/plaid/review";
import type { Budget, BudgetItem } from "@/lib/types/budget";
import type { LoanPayment } from "@/lib/types/loan";
import { requireUser } from "@/lib/supabase/auth";

type PrintPageProps = {
  searchParams: Promise<{ month?: string }>;
};

export default async function PrintPage({ searchParams }: PrintPageProps) {
  const { supabase, user } = await requireUser();
  const params = await searchParams;
  const monthKey = parseMonthKey(params.month);
  const [year, month] = monthKey.split("-");
  const monthPrefix = `${year}-${month}`;

  const { data: budgetData, error: budgetError } = await supabase
    .from("budgets")
    .select("*")
    .eq("user_id", user.id)
    .eq("month", monthKey)
    .maybeSingle();

  if (budgetError) {
    throw new Error(budgetError.message);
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
    const linkedSpend = await loadLinkedSpendForItems(
      supabase,
      user.id,
      (items as Array<BudgetItem & { source?: string | null }>).map((item) => ({
        id: item.id,
        type: item.type,
        source: item.source ?? null,
      })),
    );
    items = items.map((item) =>
      overlayLinkedSpend(item, Object.hasOwn(linkedSpend, item.id) ? linkedSpend[item.id] : undefined),
    );
  }

  const itemIds = items.map((item) => item.id);
  let loanPayments: Array<LoanPayment & { loan_name?: string }> = [];

  if (itemIds.length > 0) {
    const { data: paymentsData, error: paymentsError } = await supabase
      .from("loan_payments")
      .select("*, loans(name)")
      .eq("user_id", user.id)
      .in("budget_item_id", itemIds);

    if (paymentsError) {
      throw new Error(paymentsError.message);
    }

    loanPayments = (paymentsData ?? [])
      .filter((payment) => payment.payment_date.startsWith(monthPrefix))
      .map((payment) => ({
        ...(payment as LoanPayment),
        loan_name:
          (payment.loans as { name?: string } | null)?.name ?? "Debt",
      }));
  }

  return (
    <PrintSummaryDashboard
      monthKey={monthKey}
      budget={(budgetData as Budget | null) ?? null}
      items={items}
      loanPayments={loanPayments}
    />
  );
}
