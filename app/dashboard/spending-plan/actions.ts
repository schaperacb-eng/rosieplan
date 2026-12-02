"use server";

import { loadSpendingPlanPageData } from "@/lib/spending-plan/load-spending-plan-data";
import { createClient } from "@/lib/supabase/server";
import type { SpendingPlanFormValues } from "@/lib/types/spending-plan-ui";
import { revalidatePath } from "next/cache";

type ActionResult = {
  error?: string;
  planId?: string;
};

async function getAuthenticatedClient() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { error: "You must be logged in to manage your spending plan." as const };
  }

  return { supabase, userId: user.id };
}

function revalidateSpendingPlanPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/spending-plan");
}

function parseBudgetAmount(value: string): number | null {
  const parsed = Number(value.trim());
  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }

  return parsed;
}

function validateForm(values: SpendingPlanFormValues): string | null {
  if (!values.name.trim()) {
    return "Plan name is required.";
  }

  if (!values.cycleStartDate || !values.cycleEndDate) {
    return "Cycle start and end dates are required.";
  }

  if (values.cycleEndDate < values.cycleStartDate) {
    return "Cycle end date must be on or after the start date.";
  }

  if (values.categories.length === 0) {
    return "Add at least one category.";
  }

  for (const category of values.categories) {
    if (!category.category.trim()) {
      return "Each category needs a name.";
    }

    if (parseBudgetAmount(category.budget) === null) {
      return "Each category needs a valid budget amount.";
    }
  }

  return null;
}

export async function upsertSpendingPlanAction(
  values: SpendingPlanFormValues,
  planId?: string,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const validationError = validateForm(values);
  if (validationError) {
    return { error: validationError };
  }

  const { supabase, userId } = auth;
  const now = new Date().toISOString();
  const active = values.status === "active";

  let targetPlanId = planId;

  if (planId) {
    const { data: existing, error: existingError } = await supabase
      .from("spending_plans")
      .select("id")
      .eq("id", planId)
      .eq("user_id", userId)
      .maybeSingle();

    if (existingError) {
      return { error: existingError.message };
    }

    if (!existing) {
      return { error: "Spending plan not found." };
    }

    const { error: updateError } = await supabase
      .from("spending_plans")
      .update({
        name: values.name.trim(),
        cycle_frequency: values.frequency,
        current_cycle_start: values.cycleStartDate,
        current_cycle_end: values.cycleEndDate,
        active,
        updated_at: now,
      })
      .eq("id", planId)
      .eq("user_id", userId);

    if (updateError) {
      return { error: updateError.message };
    }
  } else {
    const { data: created, error: createError } = await supabase
      .from("spending_plans")
      .insert({
        user_id: userId,
        name: values.name.trim(),
        cycle_frequency: values.frequency,
        current_cycle_start: values.cycleStartDate,
        current_cycle_end: values.cycleEndDate,
        active,
        updated_at: now,
      })
      .select("id")
      .single();

    if (createError || !created) {
      return { error: createError?.message ?? "Could not create spending plan." };
    }

    targetPlanId = created.id;
  }

  if (!targetPlanId) {
    return { error: "Spending plan id missing." };
  }

  const { data: existingCategories, error: categoriesError } = await supabase
    .from("spending_plan_categories")
    .select("id")
    .eq("spending_plan_id", targetPlanId)
    .eq("user_id", userId);

  if (categoriesError) {
    return { error: categoriesError.message };
  }

  const submittedIds = new Set(values.categories.map((entry) => entry.id));

  const toDelete = (existingCategories ?? [])
    .map((row) => row.id as string)
    .filter((id) => !submittedIds.has(id));

  if (toDelete.length > 0) {
    const { error: deleteError } = await supabase
      .from("spending_plan_categories")
      .delete()
      .in("id", toDelete)
      .eq("user_id", userId);

    if (deleteError) {
      return { error: deleteError.message };
    }
  }

  for (const entry of values.categories) {
    const budgetAmount = parseBudgetAmount(entry.budget);
    if (budgetAmount === null) {
      return { error: "Invalid category budget." };
    }

    const payload = {
      spending_plan_id: targetPlanId,
      user_id: userId,
      category_name: entry.category.trim(),
      cycle_budget_amount: budgetAmount,
      included_in_daily_pace: entry.includedInTodaysPace,
      updated_at: now,
    };

    const isNew = !(existingCategories ?? []).some((row) => row.id === entry.id);
    if (isNew) {
      const { error: insertError } = await supabase
        .from("spending_plan_categories")
        .insert(payload);

      if (insertError) {
        return { error: insertError.message };
      }
    } else {
      const { error: updateCategoryError } = await supabase
        .from("spending_plan_categories")
        .update(payload)
        .eq("id", entry.id)
        .eq("user_id", userId);

      if (updateCategoryError) {
        return { error: updateCategoryError.message };
      }
    }
  }

  revalidateSpendingPlanPaths();
  return { planId: targetPlanId };
}

export async function refreshSpendingPlanDataAction() {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const data = await loadSpendingPlanPageData(auth.supabase, auth.userId);
  return { data };
}
