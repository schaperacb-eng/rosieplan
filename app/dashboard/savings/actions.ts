"use server";

import { calculateSavingsAccountCurrentBalance } from "@/lib/savings/utils";
import type { SavingsAccountFormData } from "@/lib/types/savings";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

type ActionResult = { error?: string };

async function getAuthenticatedClient() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { error: "You must be logged in to manage savings accounts." as const };
  }

  return { supabase, userId: user.id };
}

function revalidateSavings() {
  revalidatePath("/dashboard/savings");
  revalidatePath("/dashboard");
}

function validateSavingsAccountFormData(formData: SavingsAccountFormData): string | null {
  if (!formData.name.trim()) {
    return "Account name is required.";
  }

  if (
    Number.isNaN(formData.beginning_balance) ||
    formData.beginning_balance < 0
  ) {
    return "Enter a valid starting balance.";
  }

  if (Number.isNaN(formData.current_balance) || formData.current_balance < 0) {
    return "Enter a valid current balance.";
  }

  return null;
}

export async function createSavingsAccount(
  formData: SavingsAccountFormData,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const validationError = validateSavingsAccountFormData(formData);
  if (validationError) {
    return { error: validationError };
  }

  const { error } = await auth.supabase.from("savings_accounts").insert({
    user_id: auth.userId,
    name: formData.name.trim(),
    beginning_balance: formData.beginning_balance,
    current_balance: formData.current_balance,
  });

  if (error) {
    return { error: error.message };
  }

  revalidateSavings();
  return {};
}

export async function updateSavingsAccount(
  accountId: string,
  formData: SavingsAccountFormData,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const validationError = validateSavingsAccountFormData(formData);
  if (validationError) {
    return { error: validationError };
  }

  const { error } = await auth.supabase
    .from("savings_accounts")
    .update({
      name: formData.name.trim(),
      beginning_balance: formData.beginning_balance,
      current_balance: formData.current_balance,
      updated_at: new Date().toISOString(),
    })
    .eq("id", accountId)
    .eq("user_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  revalidateSavings();
  return {};
}

export async function deleteSavingsAccount(accountId: string): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const { count, error: linkedItemsError } = await auth.supabase
    .from("budget_items")
    .select("id", { count: "exact", head: true })
    .eq("user_id", auth.userId)
    .eq("savings_account_id", accountId);

  if (linkedItemsError) {
    return { error: linkedItemsError.message };
  }

  if ((count ?? 0) > 0) {
    return {
      error:
        "This savings account has ledger transfers linked to it. Remove or reassign those transfers before deleting the account.",
    };
  }

  const { error } = await auth.supabase
    .from("savings_accounts")
    .delete()
    .eq("id", accountId)
    .eq("user_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  revalidateSavings();
  return {};
}

export async function syncSavingsAccountBalances(
  accountIds: string[],
): Promise<ActionResult> {
  if (accountIds.length === 0) {
    return {};
  }

  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const uniqueAccountIds = [...new Set(accountIds)];

  const [{ data: accounts, error: accountsError }, { data: transferItems, error: itemsError }] =
    await Promise.all([
      auth.supabase
        .from("savings_accounts")
        .select("id, beginning_balance")
        .eq("user_id", auth.userId)
        .in("id", uniqueAccountIds),
      auth.supabase
        .from("budget_items")
        .select("*")
        .eq("user_id", auth.userId)
        .eq("type", "savings")
        .in("savings_account_id", uniqueAccountIds),
    ]);

  if (accountsError) {
    return { error: accountsError.message };
  }

  if (itemsError) {
    return { error: itemsError.message };
  }

  if (!accounts) {
    return { error: "Savings accounts could not be loaded." };
  }

  const updateResults = await Promise.all(
    accounts.map((account) => {
      const currentBalance = calculateSavingsAccountCurrentBalance(
        Number(account.beginning_balance),
        (transferItems ?? []) as Parameters<
          typeof calculateSavingsAccountCurrentBalance
        >[1],
        account.id,
      );

      return auth.supabase
        .from("savings_accounts")
        .update({
          current_balance: currentBalance,
          updated_at: new Date().toISOString(),
        })
        .eq("id", account.id)
        .eq("user_id", auth.userId);
    }),
  );

  const failedUpdate = updateResults.find((result) => result.error);
  if (failedUpdate?.error) {
    return { error: failedUpdate.error.message };
  }

  revalidateSavings();
  return {};
}
