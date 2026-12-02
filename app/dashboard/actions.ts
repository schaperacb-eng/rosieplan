"use server";

import {
  processBudgetItemLoanPayment,
  reverseBudgetItemLoanPayment,
} from "@/app/dashboard/loans/actions";
import { syncSavingsAccountBalances } from "@/app/dashboard/savings/actions";
import {
  buildBudgetItemFingerprint,
  formatMonthLabel,
  isCopyableBudgetItem,
  parseMonthKey,
  shiftMonthKey,
  shiftTransactionDateToNextMonth,
  validateBudgetAmount,
} from "@/lib/budget/utils";
import type { BudgetItemFormData, BudgetItemType } from "@/lib/types/budget";
import type { SavingsDirection } from "@/lib/types/savings";
import { validateLoanPaymentForm } from "@/lib/loans/utils";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

type ActionResult = {
  error?: string;
  message?: string;
  copiedCount?: number;
  skippedCount?: number;
  nextMonthKey?: string;
};

async function getAuthenticatedClient() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { error: "You must be logged in to manage your budget." as const };
  }

  return { supabase, userId: user.id };
}

function revalidateDashboard(month: string) {
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard?month=${month}`);
  revalidatePath("/dashboard/home");
  revalidatePath(`/dashboard/home?month=${month}`);
  revalidatePath("/dashboard/savings");
  revalidatePath("/dashboard/debt");
  revalidatePath("/dashboard/debt");
  revalidatePath("/dashboard/loans");
  revalidatePath("/dashboard/print");
}

async function verifySavingsAccountOwnership(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  userId: string,
  accountId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("savings_accounts")
    .select("id")
    .eq("id", accountId)
    .eq("user_id", userId)
    .maybeSingle();

  return !error && !!data;
}

function validateSavingsFields(
  formData: BudgetItemFormData,
): string | null {
  if (formData.type !== "savings") {
    return null;
  }

  if (!formData.savings_account_id) {
    return "Select a savings account for this transfer.";
  }

  const validDirections: SavingsDirection[] = ["to_savings", "from_savings"];
  if (
    !formData.savings_direction ||
    !validDirections.includes(formData.savings_direction)
  ) {
    return "Select a savings transfer direction.";
  }

  return null;
}

async function verifyLoanOwnership(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  userId: string,
  loanId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("loans")
    .select("id")
    .eq("id", loanId)
    .eq("user_id", userId)
    .maybeSingle();

  return !error && !!data;
}

function validateLoanFields(formData: BudgetItemFormData): string | null {
  return validateLoanPaymentForm({
    loanId: formData.loan_id,
    loanPaymentType: formData.loan_payment_type,
    principalOverride: formData.principal_override,
    interestOverride: formData.interest_override,
    extraPrincipalAmount: formData.extra_principal_amount,
  });
}

async function validateItemFormData(
  formData: BudgetItemFormData,
  supabase?: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  userId?: string,
): Promise<string | null> {
  const name = formData.name.trim();
  const category = formData.category.trim();

  if (!name) {
    return "Description is required.";
  }

  if (!category) {
    return "Category is required.";
  }

  const budgetAmountError = validateBudgetAmount(formData.budget_amount);
  if (budgetAmountError) {
    return budgetAmountError;
  }

  if (
    formData.actual_amount !== null &&
    (Number.isNaN(formData.actual_amount) || formData.actual_amount < 0)
  ) {
    return "Enter a valid actual amount, or leave it blank.";
  }

  const validTypes: BudgetItemType[] = ["income", "bill", "expense", "savings"];
  if (!validTypes.includes(formData.type)) {
    return "Select a valid item type.";
  }

  if (
    formData.transaction_date &&
    !/^\d{4}-\d{2}-\d{2}$/.test(formData.transaction_date)
  ) {
    return "Enter a valid transaction date.";
  }

  const savingsError = validateSavingsFields(formData);
  if (savingsError) {
    return savingsError;
  }

  const loanError = validateLoanFields(formData);
  if (loanError) {
    return loanError;
  }

  if (formData.loan_id && supabase && userId) {
    const ownsLoan = await verifyLoanOwnership(
      supabase,
      userId,
      formData.loan_id,
    );
    if (!ownsLoan) {
      return "Selected loan was not found.";
    }
  }

  if (
    formData.type === "savings" &&
    formData.savings_account_id &&
    supabase &&
    userId
  ) {
    const ownsAccount = await verifySavingsAccountOwnership(
      supabase,
      userId,
      formData.savings_account_id,
    );
    if (!ownsAccount) {
      return "Selected savings account was not found.";
    }
  }

  return null;
}

function buildBudgetItemPayload(formData: BudgetItemFormData, resetLoanProcessed = true) {
  const isSavings = formData.type === "savings";
  const hasLoan = !!formData.loan_id;

  return {
    name: formData.name.trim(),
    category: formData.category.trim(),
    type: formData.type,
    budget_amount: formData.budget_amount,
    actual_amount: formData.actual_amount,
    paid: formData.paid,
    transaction_date: formData.transaction_date,
    savings_account_id: isSavings ? formData.savings_account_id : null,
    savings_direction: isSavings ? formData.savings_direction : null,
    loan_id: hasLoan ? formData.loan_id : null,
    loan_payment_type: hasLoan ? formData.loan_payment_type : null,
    principal_override:
      hasLoan && formData.loan_payment_type === "manual_split"
        ? formData.principal_override
        : null,
    interest_override:
      hasLoan && formData.loan_payment_type === "manual_split"
        ? formData.interest_override
        : null,
    extra_principal_amount: hasLoan ? formData.extra_principal_amount : 0,
    ...(resetLoanProcessed ? { loan_payment_processed: false } : {}),
  };
}

async function syncBudgetItemLoanEffect(
  itemId: string,
  cleared: boolean,
  hasLoanLink: boolean,
): Promise<ActionResult> {
  if (!hasLoanLink) {
    return reverseBudgetItemLoanPayment(itemId);
  }

  if (cleared) {
    return processBudgetItemLoanPayment(itemId);
  }

  return reverseBudgetItemLoanPayment(itemId);
}

async function syncAffectedSavingsAccounts(
  accountIds: Array<string | null | undefined>,
): Promise<ActionResult> {
  const ids = accountIds.filter((id): id is string => !!id);
  if (ids.length === 0) {
    return {};
  }

  return syncSavingsAccountBalances(ids);
}

export async function createBudget(
  month: string,
  beginningBalance: number,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const monthKey = parseMonthKey(month);

  if (Number.isNaN(beginningBalance)) {
    return { error: "Enter a valid beginning balance." };
  }

  const { error } = await auth.supabase.from("budgets").insert({
    user_id: auth.userId,
    month: monthKey,
    beginning_balance: beginningBalance,
  });

  if (error) {
    return { error: error.message };
  }

  revalidateDashboard(monthKey);
  return {};
}

export async function updateBeginningBalance(
  budgetId: string,
  beginningBalance: number,
  month: string,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  if (Number.isNaN(beginningBalance)) {
    return { error: "Enter a valid beginning balance." };
  }

  const { error } = await auth.supabase
    .from("budgets")
    .update({ beginning_balance: beginningBalance })
    .eq("id", budgetId)
    .eq("user_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  revalidateDashboard(parseMonthKey(month));
  return {};
}

export async function addBudgetItem(
  budgetId: string,
  month: string,
  formData: BudgetItemFormData,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const validationError = await validateItemFormData(
    formData,
    auth.supabase,
    auth.userId,
  );
  if (validationError) {
    return { error: validationError };
  }

  const { data: budget, error: budgetError } = await auth.supabase
    .from("budgets")
    .select("id")
    .eq("id", budgetId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (budgetError) {
    return { error: budgetError.message };
  }

  if (!budget) {
    return { error: "Budget not found." };
  }

  const { data: insertedItem, error } = await auth.supabase
    .from("budget_items")
    .insert({
      budget_id: budgetId,
      user_id: auth.userId,
      ...buildBudgetItemPayload(formData),
    })
    .select("id, loan_id, paid")
    .single();

  if (error) {
    return { error: error.message };
  }

  const syncResult = await syncAffectedSavingsAccounts([
    formData.savings_account_id,
  ]);
  if (syncResult.error) {
    return { error: syncResult.error };
  }

  const loanSyncResult = await syncBudgetItemLoanEffect(
    insertedItem.id,
    insertedItem.paid,
    !!insertedItem.loan_id,
  );
  if (loanSyncResult.error) {
    return { error: loanSyncResult.error };
  }

  revalidateDashboard(parseMonthKey(month));
  return {};
}

export async function updateBudgetItem(
  itemId: string,
  month: string,
  formData: BudgetItemFormData,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const validationError = await validateItemFormData(
    formData,
    auth.supabase,
    auth.userId,
  );
  if (validationError) {
    return { error: validationError };
  }

  const { data: existingItem, error: existingItemError } = await auth.supabase
    .from("budget_items")
    .select("savings_account_id, loan_id, paid")
    .eq("id", itemId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (existingItemError) {
    return { error: existingItemError.message };
  }

  if (existingItem?.loan_id && existingItem.loan_id !== formData.loan_id) {
    const reverseResult = await reverseBudgetItemLoanPayment(itemId);
    if (reverseResult.error) {
      return { error: reverseResult.error };
    }
  }

  const { error } = await auth.supabase
    .from("budget_items")
    .update(buildBudgetItemPayload(formData))
    .eq("id", itemId)
    .eq("user_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  const syncResult = await syncAffectedSavingsAccounts([
    existingItem?.savings_account_id,
    formData.savings_account_id,
  ]);
  if (syncResult.error) {
    return { error: syncResult.error };
  }

  const loanSyncResult = await syncBudgetItemLoanEffect(
    itemId,
    formData.paid,
    !!formData.loan_id,
  );
  if (loanSyncResult.error) {
    return { error: loanSyncResult.error };
  }

  revalidateDashboard(parseMonthKey(month));
  return {};
}

export async function toggleBudgetItemCleared(
  itemId: string,
  cleared: boolean,
  month: string,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const { data: existingItem, error: existingItemError } = await auth.supabase
    .from("budget_items")
    .select("savings_account_id, loan_id, paid")
    .eq("id", itemId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (existingItemError) {
    return { error: existingItemError.message };
  }

  const { error } = await auth.supabase
    .from("budget_items")
    .update({ paid: cleared })
    .eq("id", itemId)
    .eq("user_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  const syncResult = await syncAffectedSavingsAccounts([
    existingItem?.savings_account_id,
  ]);
  if (syncResult.error) {
    return { error: syncResult.error };
  }

  const loanSyncResult = await syncBudgetItemLoanEffect(
    itemId,
    cleared,
    !!existingItem?.loan_id,
  );
  if (loanSyncResult.error) {
    return { error: loanSyncResult.error };
  }

  revalidateDashboard(parseMonthKey(month));
  return {};
}

export async function deleteBudgetItem(
  itemId: string,
  month: string,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const { data: existingItem, error: existingItemError } = await auth.supabase
    .from("budget_items")
    .select("savings_account_id, loan_id, paid")
    .eq("id", itemId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (existingItemError) {
    return { error: existingItemError.message };
  }

  if (existingItem?.loan_id) {
    const reverseResult = await reverseBudgetItemLoanPayment(itemId);
    if (reverseResult.error) {
      return { error: reverseResult.error };
    }
  }

  const { error } = await auth.supabase
    .from("budget_items")
    .delete()
    .eq("id", itemId)
    .eq("user_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  const syncResult = await syncAffectedSavingsAccounts([
    existingItem?.savings_account_id,
  ]);
  if (syncResult.error) {
    return { error: syncResult.error };
  }

  revalidateDashboard(parseMonthKey(month));
  return {};
}

export async function copyBudgetToNextMonth(
  budgetId: string,
  currentMonth: string,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const monthKey = parseMonthKey(currentMonth);
  const nextMonthKey = shiftMonthKey(monthKey, 1);

  const { data: sourceBudget, error: sourceBudgetError } = await auth.supabase
    .from("budgets")
    .select("*")
    .eq("id", budgetId)
    .eq("user_id", auth.userId)
    .maybeSingle();

  if (sourceBudgetError) {
    return { error: sourceBudgetError.message };
  }

  if (!sourceBudget) {
    return { error: "Budget not found." };
  }

  const { data: sourceItems, error: sourceItemsError } = await auth.supabase
    .from("budget_items")
    .select("*")
    .eq("budget_id", budgetId)
    .eq("user_id", auth.userId)
    .order("created_at", { ascending: true });

  if (sourceItemsError) {
    return { error: sourceItemsError.message };
  }

  const { data: initialTargetBudget, error: targetBudgetError } = await auth.supabase
    .from("budgets")
    .select("*")
    .eq("user_id", auth.userId)
    .eq("month", nextMonthKey)
    .maybeSingle();

  if (targetBudgetError) {
    return { error: targetBudgetError.message };
  }

  let targetBudget = initialTargetBudget;

  if (!targetBudget) {
    const { data: createdBudget, error: createBudgetError } = await auth.supabase
      .from("budgets")
      .insert({
        user_id: auth.userId,
        month: nextMonthKey,
        beginning_balance: sourceBudget.beginning_balance,
      })
      .select("*")
      .single();

    if (createBudgetError) {
      return { error: createBudgetError.message };
    }

    targetBudget = createdBudget;
  }

  const { data: existingItems, error: existingItemsError } = await auth.supabase
    .from("budget_items")
    .select("*")
    .eq("budget_id", targetBudget.id)
    .eq("user_id", auth.userId);

  if (existingItemsError) {
    return { error: existingItemsError.message };
  }

  const existingFingerprints = new Set(
    (existingItems ?? []).map((item) =>
      buildBudgetItemFingerprint({
        name: item.name,
        category: item.category,
        budget_amount: Number(item.budget_amount),
        type: item.type,
        transaction_date: item.transaction_date,
      }),
    ),
  );

  const copyableItems = (sourceItems ?? []).filter(isCopyableBudgetItem);

  const itemsToInsert = copyableItems.flatMap((item) => {
    const transactionDate = shiftTransactionDateToNextMonth(
      item.transaction_date,
      nextMonthKey,
    );

    const fingerprint = buildBudgetItemFingerprint({
      name: item.name,
      category: item.category,
      budget_amount: Number(item.budget_amount),
      type: item.type,
      transaction_date: transactionDate,
    });

    if (existingFingerprints.has(fingerprint)) {
      return [];
    }

    existingFingerprints.add(fingerprint);

    return [
      {
        budget_id: targetBudget!.id,
        user_id: auth.userId,
        name: item.name,
        category: item.category,
        type: item.type,
        budget_amount: item.budget_amount,
        actual_amount: null,
        paid: false,
        transaction_date: transactionDate,
        savings_account_id: item.savings_account_id ?? null,
        savings_direction: item.savings_direction ?? null,
        loan_id: item.loan_id ?? null,
        loan_payment_type: item.loan_id ? item.loan_payment_type : null,
        principal_override: item.loan_id ? item.principal_override : null,
        interest_override: item.loan_id ? item.interest_override : null,
        extra_principal_amount: item.loan_id
          ? Number(item.extra_principal_amount ?? 0)
          : 0,
        loan_payment_processed: false,
      },
    ];
  });

  if (itemsToInsert.length > 0) {
    const { error: insertError } = await auth.supabase
      .from("budget_items")
      .insert(itemsToInsert);

    if (insertError) {
      return { error: insertError.message };
    }

    const syncResult = await syncAffectedSavingsAccounts(
      itemsToInsert.map((item) => item.savings_account_id),
    );
    if (syncResult.error) {
      return { error: syncResult.error };
    }
  }

  revalidateDashboard(monthKey);
  revalidateDashboard(nextMonthKey);

  const copiedCount = itemsToInsert.length;
  const duplicateCount = copyableItems.length - copiedCount;
  const nextMonthLabel = formatMonthLabel(nextMonthKey);

  let message = "";
  if (copiedCount === 0 && copyableItems.length > 0) {
    message = `All budgeted items were already copied to ${nextMonthLabel}.`;
  } else if (copiedCount === 0) {
    message = `No budgeted items to copy to ${nextMonthLabel}.`;
  } else if (duplicateCount > 0) {
    message = `${copiedCount} budgeted item${copiedCount === 1 ? "" : "s"} copied to ${nextMonthLabel}. ${duplicateCount} duplicate${duplicateCount === 1 ? "" : "s"} skipped.`;
  } else {
    message = `${copiedCount} budgeted item${copiedCount === 1 ? "" : "s"} copied to ${nextMonthLabel}.`;
  }

  return {
    message,
    copiedCount,
    skippedCount: duplicateCount,
    nextMonthKey,
  };
}
