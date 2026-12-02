"use server";

import { applySavedRulesAndCommit, assignCategories, markDisposition, matchBudgetLine } from "@/lib/plaid/commit-review";
import type { CategoryChoice, PlannedBudgetLine } from "@/lib/plaid/review";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export type ReviewRequest = {
  ids: string[];
  action: "category" | "exclude" | "transfer" | "match";
  categoryId?: string;
  matchBudgetItemId?: string;
  plannedBudgetItemId?: string | null;
  replaceActual?: boolean;
  saveRule?: boolean;
};

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    return { error: "You must be signed in." as const };
  }
  return { supabase, userId: user.id };
}

async function loadReviewCategory(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  categoryId: string | undefined,
  plannedBudgetItemId: string | null | undefined,
): Promise<CategoryChoice | null> {
  if (categoryId) {
    const { data, error } = await supabase
      .from("categories")
      .select("id, name, category_type")
      .eq("id", categoryId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data) {
      return null;
    }
    const categoryType =
      data.category_type === "income" || data.category_type === "both" ? data.category_type : "expense";
    return { id: data.id, name: data.name, categoryType };
  }
  if (!plannedBudgetItemId) {
    return null;
  }
  const line = await supabase
    .from("budget_items")
    .select("category")
    .eq("id", plannedBudgetItemId)
    .eq("user_id", userId)
    .maybeSingle();
  const name = line.data?.category;
  if (!name) {
    return null;
  }
  const match = await supabase
    .from("categories")
    .select("id, name, category_type")
    .eq("user_id", userId)
    .eq("name", name)
    .maybeSingle();
  if (!match.data) {
    return null;
  }
  const categoryType =
    match.data.category_type === "income" || match.data.category_type === "both"
      ? match.data.category_type
      : "expense";
  return { id: match.data.id, name: match.data.name, categoryType };
}

function revalidateReview() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/transactions");
  revalidatePath("/dashboard/transactions/review");
  revalidatePath("/dashboard/print");
}

export async function reviewTransactions(request: ReviewRequest): Promise<{ error?: string }> {
  const auth = await requireUser();
  if ("error" in auth) {
    return { error: auth.error };
  }
  const ids = [...new Set(request.ids.map((id) => id.trim()).filter(Boolean))].slice(0, 100);
  if (ids.length === 0) {
    return { error: "Choose at least one transaction." };
  }

  try {
    if (request.action === "exclude" || request.action === "transfer") {
      await markDisposition(
        auth.supabase,
        auth.userId,
        ids,
        request.action === "exclude" ? "excluded" : "transfer",
        Boolean(request.saveRule),
      );
    } else if (request.action === "match") {
      if (ids.length !== 1 || !request.matchBudgetItemId) {
        return { error: "Match one transaction to one planned line." };
      }
      const { data, error } = await auth.supabase
        .from("budget_items")
        .select("id, name, category, type, budget_amount, actual_amount, loan_id, budget_id, source")
        .eq("id", request.matchBudgetItemId)
        .eq("user_id", auth.userId)
        .maybeSingle();
      if (error || !data) {
        return { error: "That planned line was not found." };
      }
      if (data.source === "bank_import") {
        return { error: "Pick a line you entered on the budget, not another bank row." };
      }
      const budget = await auth.supabase
        .from("budgets")
        .select("month")
        .eq("id", data.budget_id)
        .eq("user_id", auth.userId)
        .maybeSingle();
      const line: PlannedBudgetLine = {
        id: data.id,
        name: data.name,
        category: data.category,
        type: data.type,
        budgetAmount: Number(data.budget_amount),
        actualAmount: data.actual_amount == null ? null : Number(data.actual_amount),
        loanId: data.loan_id,
        month: budget.data?.month ?? "",
      };
      await matchBudgetLine(auth.supabase, auth.userId, ids[0], line, Boolean(request.replaceActual));
    } else {
      const category = await loadReviewCategory(
        auth.supabase,
        auth.userId,
        request.categoryId,
        request.plannedBudgetItemId,
      );
      if (!category) {
        return {
          error: request.plannedBudgetItemId
            ? "Could not find a category with the same name as that planned line."
            : "Choose a category.",
        };
      }
      await assignCategories(
        auth.supabase,
        auth.userId,
        ids,
        category,
        Boolean(request.saveRule),
        request.plannedBudgetItemId,
      );
    }
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not update those transactions." };
  }

  revalidateReview();
  return {};
}

export async function rerunMerchantRules(): Promise<{ error?: string }> {
  const auth = await requireUser();
  if ("error" in auth) {
    return { error: auth.error };
  }
  try {
    await applySavedRulesAndCommit(auth.supabase, auth.userId);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not apply merchant rules." };
  }
  revalidateReview();
  return {};
}
