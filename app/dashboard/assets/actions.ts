"use server";

import { assetStatusOptions, assetTypeOptions } from "@/lib/assets/utils";
import type { AssetFormData } from "@/lib/types/asset";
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
    return { error: "You must be logged in to manage assets." as const };
  }

  return { supabase, userId: user.id };
}

function revalidateAssetPaths(assetId?: string) {
  revalidatePath("/dashboard/assets");
  revalidatePath("/dashboard/debt");
  revalidatePath("/dashboard/loans");
  revalidatePath("/dashboard");
  if (assetId) {
    revalidatePath(`/dashboard/assets/${assetId}`);
  }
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

  const validStatuses = assetStatusOptions.map((option) => option.value);
  if (!validStatuses.includes(formData.status)) {
    return "Select a valid status.";
  }

  if (Number.isNaN(formData.current_value) || formData.current_value < 0) {
    return "Enter a valid estimated current value.";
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

  if (!Array.isArray(formData.loan_ids)) {
    return "Linked loans must be a valid list.";
  }

  const uniqueLoanIds = new Set(formData.loan_ids);
  if (uniqueLoanIds.size !== formData.loan_ids.length) {
    return "Each loan can only be linked once to this asset.";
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

async function verifyLoanOwnership(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  loanIds: string[],
): Promise<string | null> {
  if (loanIds.length === 0) {
    return null;
  }

  const { data, error } = await supabase
    .from("loans")
    .select("id")
    .eq("user_id", userId)
    .in("id", loanIds);

  if (error) {
    return error.message;
  }

  if ((data ?? []).length !== loanIds.length) {
    return "One or more selected loans were not found.";
  }

  return null;
}

async function syncAssetLoans(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  assetId: string,
  loanIds: string[],
): Promise<string | null> {
  const ownsAsset = await verifyAssetOwnership(supabase, userId, assetId);
  if (!ownsAsset) {
    return "Asset not found.";
  }

  const ownershipError = await verifyLoanOwnership(supabase, userId, loanIds);
  if (ownershipError) {
    return ownershipError;
  }

  const { data: existingLinks, error: existingError } = await supabase
    .from("asset_loans")
    .select("loan_id")
    .eq("asset_id", assetId)
    .eq("user_id", userId);

  if (existingError) {
    return existingError.message;
  }

  const existingIds = new Set((existingLinks ?? []).map((link) => link.loan_id));
  const targetIds = new Set(loanIds);
  const toRemove = [...existingIds].filter((loanId) => !targetIds.has(loanId));
  const toAdd = [...targetIds].filter((loanId) => !existingIds.has(loanId));

  if (toRemove.length > 0) {
    const { error: deleteError } = await supabase
      .from("asset_loans")
      .delete()
      .eq("asset_id", assetId)
      .eq("user_id", userId)
      .in("loan_id", toRemove);

    if (deleteError) {
      return deleteError.message;
    }
  }

  if (toAdd.length > 0) {
    const { error: insertError } = await supabase.from("asset_loans").insert(
      toAdd.map((loanId) => ({
        user_id: userId,
        asset_id: assetId,
        loan_id: loanId,
      })),
    );

    if (insertError) {
      return insertError.message;
    }
  }

  return null;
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

  const ownershipError = await verifyLoanOwnership(
    auth.supabase,
    auth.userId,
    formData.loan_ids,
  );
  if (ownershipError) {
    return { error: ownershipError };
  }

  const { data: asset, error } = await auth.supabase
    .from("assets")
    .insert({
      user_id: auth.userId,
      name: formData.name.trim(),
      asset_type: formData.asset_type,
      current_value: formData.current_value,
      purchase_price: formData.purchase_price,
      purchase_date: formData.purchase_date,
      status: formData.status,
      notes: formData.notes?.trim() || null,
    })
    .select("id")
    .single();

  if (error || !asset) {
    return { error: error?.message ?? "Could not create asset." };
  }

  const syncError = await syncAssetLoans(
    auth.supabase,
    auth.userId,
    asset.id,
    formData.loan_ids,
  );

  if (syncError) {
    await auth.supabase
      .from("assets")
      .delete()
      .eq("id", asset.id)
      .eq("user_id", auth.userId);
    return {
      error: `Asset was not saved because linked loans could not be updated: ${syncError}`,
    };
  }

  revalidateAssetPaths(asset.id);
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

  const ownsAsset = await verifyAssetOwnership(auth.supabase, auth.userId, assetId);
  if (!ownsAsset) {
    return { error: "Asset not found." };
  }

  const ownershipError = await verifyLoanOwnership(
    auth.supabase,
    auth.userId,
    formData.loan_ids,
  );
  if (ownershipError) {
    return { error: ownershipError };
  }

  const { error } = await auth.supabase
    .from("assets")
    .update({
      name: formData.name.trim(),
      asset_type: formData.asset_type,
      current_value: formData.current_value,
      purchase_price: formData.purchase_price,
      purchase_date: formData.purchase_date,
      status: formData.status,
      notes: formData.notes?.trim() || null,
    })
    .eq("id", assetId)
    .eq("user_id", auth.userId);

  if (error) {
    return { error: error.message };
  }

  const syncError = await syncAssetLoans(
    auth.supabase,
    auth.userId,
    assetId,
    formData.loan_ids,
  );

  if (syncError) {
    return {
      error: `Asset details saved, but linked loans could not be updated: ${syncError}`,
    };
  }

  revalidateAssetPaths(assetId);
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

  revalidateAssetPaths();
  return {};
}
