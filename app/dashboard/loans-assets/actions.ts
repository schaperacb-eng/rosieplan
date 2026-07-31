"use server";

import type { AssetFormData, LoanFormData } from "@/lib/types/loans-assets";
import {
  assetTypeOptions,
  loanTypeOptions,
} from "@/lib/loans-assets/utils";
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
    return { error: "You must be logged in to manage loans and assets." as const };
  }

  return { supabase, userId: user.id };
}

function revalidateLoansAssets() {
  revalidatePath("/dashboard/loans-assets");
}

function isValidDate(value: string | null): boolean {
  if (!value) {
    return true;
  }

  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function validateAssetFormData(formData: AssetFormData): string | null {
  if (!formData.name.trim()) {
    return "Asset name is required.";
  }

  const validTypes = assetTypeOptions.map((option) => option.value);
  if (!validTypes.includes(formData.asset_type)) {
    return "Select a valid asset type.";
  }

  if (Number.isNaN(formData.current_value) || formData.current_value < 0) {
    return "Enter a valid current value.";
  }

  if (
    formData.purchase_price !== null &&
    (Number.isNaN(formData.purchase_price) || formData.purchase_price < 0)
  ) {
    return "Enter a valid purchase price, or leave it blank.";
  }

  if (!isValidDate(formData.purchase_date)) {
    return "Enter a valid purchase date.";
  }

  return null;
}

function validateLoanFormData(formData: LoanFormData): string | null {
  if (!formData.name.trim()) {
    return "Loan name is required.";
  }

  const validTypes = loanTypeOptions.map((option) => option.value);
  if (!validTypes.includes(formData.loan_type)) {
    return "Select a valid loan type.";
  }

  if (Number.isNaN(formData.original_balance) || formData.original_balance < 0) {
    return "Enter a valid original balance.";
  }

  if (Number.isNaN(formData.current_balance) || formData.current_balance < 0) {
    return "Enter a valid current balance.";
  }

  if (
    formData.interest_rate !== null &&
    (Number.isNaN(formData.interest_rate) || formData.interest_rate < 0)
  ) {
    return "Enter a valid interest rate, or leave it blank.";
  }

  if (
    formData.monthly_payment !== null &&
    (Number.isNaN(formData.monthly_payment) || formData.monthly_payment < 0)
  ) {
    return "Enter a valid monthly payment, or leave it blank.";
  }

  if (
    !isValidDate(formData.start_date) ||
    !isValidDate(formData.payoff_date) ||
    !isValidDate(formData.next_payment_date)
  ) {
    return "Enter valid dates for the loan.";
  }

  return null;
}

async function verifyAssetOwnership(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  assetId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("assets")
    .select("id")
    .eq("id", assetId)
    .eq("user_id", userId)
    .maybeSingle();

  return !error && Boolean(data);
}

export async function createAsset(formData: AssetFormData): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const validationError = validateAssetFormData(formData);
  if (validationError) {
    return { error: validationError };
  }

  const { error } = await auth.supabase.from("assets").insert({
    user_id: auth.userId,
    name: formData.name.trim(),
    asset_type: formData.asset_type,
    current_value: formData.current_value,
    purchase_price: formData.purchase_price,
    purchase_date: formData.purchase_date,
    notes: formData.notes?.trim() || null,
  });

  if (error) {
    return { error: error.message };
  }

  revalidateLoansAssets();
  return {};
}

export async function updateAsset(
  assetId: string,
  formData: AssetFormData,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const validationError = validateAssetFormData(formData);
  if (validationError) {
    return { error: validationError };
  }

  const { error } = await auth.supabase
    .from("assets")
    .update({
      name: formData.name.trim(),
      asset_type: formData.asset_type,
      current_value: formData.current_value,
      purchase_price: formData.purchase_price,
      purchase_date: formData.purchase_date,
      notes: formData.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", assetId)
    .eq("user_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  revalidateLoansAssets();
  return {};
}

export async function deleteAsset(assetId: string): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const { error } = await auth.supabase
    .from("assets")
    .delete()
    .eq("id", assetId)
    .eq("user_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  revalidateLoansAssets();
  return {};
}

export async function createLoan(formData: LoanFormData): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const validationError = validateLoanFormData(formData);
  if (validationError) {
    return { error: validationError };
  }

  if (formData.asset_id) {
    const ownsAsset = await verifyAssetOwnership(
      auth.supabase,
      auth.userId,
      formData.asset_id,
    );
    if (!ownsAsset) {
      return { error: "Selected asset was not found." };
    }
  }

  const { error } = await auth.supabase.from("loans").insert({
    user_id: auth.userId,
    asset_id: formData.asset_id,
    name: formData.name.trim(),
    loan_type: formData.loan_type,
    lender: formData.lender?.trim() || null,
    original_balance: formData.original_balance,
    current_balance: formData.current_balance,
    interest_rate: formData.interest_rate,
    monthly_payment: formData.monthly_payment,
    start_date: formData.start_date,
    payoff_date: formData.payoff_date,
    next_payment_date: formData.next_payment_date,
    notes: formData.notes?.trim() || null,
  });

  if (error) {
    return { error: error.message };
  }

  revalidateLoansAssets();
  return {};
}

export async function updateLoan(
  loanId: string,
  formData: LoanFormData,
): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const validationError = validateLoanFormData(formData);
  if (validationError) {
    return { error: validationError };
  }

  if (formData.asset_id) {
    const ownsAsset = await verifyAssetOwnership(
      auth.supabase,
      auth.userId,
      formData.asset_id,
    );
    if (!ownsAsset) {
      return { error: "Selected asset was not found." };
    }
  }

  const { error } = await auth.supabase
    .from("loans")
    .update({
      asset_id: formData.asset_id,
      name: formData.name.trim(),
      loan_type: formData.loan_type,
      lender: formData.lender?.trim() || null,
      original_balance: formData.original_balance,
      current_balance: formData.current_balance,
      interest_rate: formData.interest_rate,
      monthly_payment: formData.monthly_payment,
      start_date: formData.start_date,
      payoff_date: formData.payoff_date,
      next_payment_date: formData.next_payment_date,
      notes: formData.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", loanId)
    .eq("user_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  revalidateLoansAssets();
  return {};
}

export async function deleteLoan(loanId: string): Promise<ActionResult> {
  const auth = await getAuthenticatedClient();
  if ("error" in auth) {
    return { error: auth.error };
  }

  const { error } = await auth.supabase
    .from("loans")
    .delete()
    .eq("id", loanId)
    .eq("user_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  revalidateLoansAssets();
  return {};
}
