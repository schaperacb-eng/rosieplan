import AvailableToSpendScreen from "@/components/available-to-spend-screen";
import { buildAvailableToSpend } from "@/lib/budget/available-to-spend";
import { parseMonthKey } from "@/lib/budget/utils";
import type { BudgetItem } from "@/lib/types/budget";
import { requireUser } from "@/lib/supabase/auth";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Available to Spend — RosiePlan",
};

type HomePageProps = {
  searchParams: Promise<{ month?: string }>;
};

export default async function AvailableToSpendPage({
  searchParams,
}: HomePageProps) {
  const { supabase, user } = await requireUser();
  const params = await searchParams;
  const monthKey = parseMonthKey(params.month);

  const { data: budgetData, error: budgetError } = await supabase
    .from("budgets")
    .select("*")
    .eq("user_id", user.id)
    .eq("month", monthKey)
    .maybeSingle();

  if (budgetError) {
    return (
      <div className="rounded-2xl border border-rosie-200 bg-rosie-50 p-6 text-rosie-600">
        <h2 className="text-lg font-semibold">Could not load your budget</h2>
        <p className="mt-2 text-sm">{budgetError.message}</p>
      </div>
    );
  }

  let items: BudgetItem[] = [];

  if (budgetData) {
    const { data: itemsData, error: itemsError } = await supabase
      .from("budget_items")
      .select("*")
      .eq("budget_id", budgetData.id)
      .eq("user_id", user.id);

    if (itemsError) {
      throw new Error(itemsError.message);
    }

    items = (itemsData ?? []) as BudgetItem[];
  }

  return (
    <AvailableToSpendScreen
      monthKey={monthKey}
      hasBudget={Boolean(budgetData)}
      summary={buildAvailableToSpend(items)}
    />
  );
}
