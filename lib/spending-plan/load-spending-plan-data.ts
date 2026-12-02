import { loadLinkedSpendForItems } from "@/lib/plaid/commit-review";
import {
  buildSpendingPlanView,
  getTodayIsoDate,
  withLinkedBankSpend,
  type SpendingPlanBudgetItemSlice,
} from "@/lib/spending-plan/budget-ledger";
import { buildDefaultJenniferPlanInsert } from "@/lib/spending-plan/default-plan";
import type {
  SpendingPlanCategoryRow,
  SpendingPlanRow,
  SpendingPlanView,
} from "@/lib/types/spending-plan-ui";
import type { SupabaseClient } from "@supabase/supabase-js";

export type SpendingPlanPageData = {
  plans: SpendingPlanView[];
  initialSelectedPlanId: string | null;
};

type BudgetItemWithSource = SpendingPlanBudgetItemSlice & { source: string | null };

async function fetchBudgetItemsForUser(
  supabase: SupabaseClient,
  userId: string,
): Promise<BudgetItemWithSource[]> {
  const { data, error } = await supabase
    .from("budget_items")
    .select("id, user_id, name, category, type, actual_amount, transaction_date, source")
    .eq("user_id", userId);

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as BudgetItemWithSource[];
}

async function fetchPlanRows(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ plans: SpendingPlanRow[]; categories: SpendingPlanCategoryRow[] }> {
  const { data: plans, error: plansError } = await supabase
    .from("spending_plans")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });

  if (plansError) {
    throw new Error(plansError.message);
  }

  const planList = (plans ?? []) as SpendingPlanRow[];
  if (planList.length === 0) {
    return { plans: [], categories: [] };
  }

  const planIds = planList.map((plan) => plan.id);
  const { data: categories, error: categoriesError } = await supabase
    .from("spending_plan_categories")
    .select("*")
    .eq("user_id", userId)
    .in("spending_plan_id", planIds)
    .order("created_at", { ascending: true });

  if (categoriesError) {
    throw new Error(categoriesError.message);
  }

  return {
    plans: planList,
    categories: (categories ?? []) as SpendingPlanCategoryRow[],
  };
}

async function ensureJenniferDefaultPlan(
  supabase: SupabaseClient,
  userId: string,
  todayIso: string,
): Promise<{ plans: SpendingPlanRow[]; categories: SpendingPlanCategoryRow[] }> {
  const seed = buildDefaultJenniferPlanInsert(userId, todayIso);

  const { data: plan, error: planError } = await supabase
    .from("spending_plans")
    .insert(seed.plan)
    .select("*")
    .single();

  if (planError || !plan) {
    throw new Error(planError?.message ?? "Could not create default spending plan.");
  }

  const categoryPayload = seed.categories.map((entry) => ({
    ...entry,
    spending_plan_id: plan.id,
  }));

  const { data: categoryRows, error: categoryError } = await supabase
    .from("spending_plan_categories")
    .insert(categoryPayload)
    .select("*");

  if (categoryError) {
    throw new Error(categoryError.message);
  }

  return {
    plans: [plan as SpendingPlanRow],
    categories: (categoryRows ?? []) as SpendingPlanCategoryRow[],
  };
}

export async function loadSpendingPlanPageData(
  supabase: SupabaseClient,
  userId: string,
  todayIso: string = getTodayIsoDate(),
): Promise<SpendingPlanPageData> {
  let { plans, categories } = await fetchPlanRows(supabase, userId);

  if (plans.length === 0) {
    ({ plans, categories } = await ensureJenniferDefaultPlan(supabase, userId, todayIso));
  }

  const budgetRows = await fetchBudgetItemsForUser(supabase, userId);
  const linkedSpend = await loadLinkedSpendForItems(
    supabase,
    userId,
    budgetRows.map((item) => ({
      id: item.id,
      type: item.type,
      source: item.source,
    })),
  );
  const budgetItems = withLinkedBankSpend(budgetRows, linkedSpend);

  const views = plans.map((plan) => {
    const planCategories = categories.filter(
      (row) => row.spending_plan_id === plan.id,
    );
    return buildSpendingPlanView(plan, planCategories, budgetItems, userId);
  });

  const initialSelectedPlanId =
    views.find((plan) => plan.status === "active")?.id ?? views[0]?.id ?? null;

  return {
    plans: views,
    initialSelectedPlanId,
  };
}
