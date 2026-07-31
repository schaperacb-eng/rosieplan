import type { SupabaseClient } from "@supabase/supabase-js";
import { buildAssetSummary } from "@/lib/assets/debt-ratios";
import {
  buildAssetLoanContext,
  normalizeAsset,
  normalizeLinkedLoan,
} from "@/lib/assets/queries";
import type { Asset, AssetLoanContext, AssetLoanLink, AssetSummary } from "@/lib/types/asset";

/** Asset columns required for net worth (must include `current_value` and `status`). */
export const NET_WORTH_ASSET_SELECT =
  "id, user_id, name, asset_type, current_value, purchase_price, purchase_date, status, notes, created_at, updated_at";

/** Loan columns required to sum active debt balances in net worth. */
export const NET_WORTH_LOAN_SELECT =
  "id, name, lender, debt_type, loan_type, current_balance, status, annual_interest_rate, regular_payment, payment_frequency, first_payment_date, due_day, planned_extra_payment, interest_rate, monthly_payment, balance_as_of_date";

export function buildNetWorthSummary(
  assets: Asset[],
  context: AssetLoanContext,
): AssetSummary {
  return buildAssetSummary(assets, context);
}

export function buildNetWorthSummaryFromRows(input: {
  assetRows: Record<string, unknown>[];
  loanRows: Record<string, unknown>[];
  assetLoans: AssetLoanLink[];
}): AssetSummary {
  const assets = input.assetRows.map((row) => normalizeAsset(row));
  const loans = input.loanRows.map((row) => normalizeLinkedLoan(row));
  const context = buildAssetLoanContext({
    assetLoans: input.assetLoans,
    loans,
  });
  return buildNetWorthSummary(assets, context);
}

export async function loadNetWorthSummaryForUser(
  supabase: SupabaseClient,
  userId: string,
): Promise<AssetSummary> {
  const [
    { data: assetRows, error: assetsError },
    { data: loanRows, error: loansError },
    { data: assetLoans, error: assetLoansError },
  ] = await Promise.all([
    supabase
      .from("assets")
      .select(NET_WORTH_ASSET_SELECT)
      .eq("user_id", userId),
    supabase.from("loans").select(NET_WORTH_LOAN_SELECT).eq("user_id", userId),
    supabase.from("asset_loans").select("*").eq("user_id", userId),
  ]);

  if (assetsError) {
    throw new Error(assetsError.message);
  }
  if (loansError) {
    throw new Error(loansError.message);
  }
  if (assetLoansError) {
    throw new Error(assetLoansError.message);
  }

  return buildNetWorthSummaryFromRows({
    assetRows: (assetRows ?? []) as Record<string, unknown>[],
    loanRows: (loanRows ?? []) as Record<string, unknown>[],
    assetLoans: (assetLoans ?? []) as AssetLoanLink[],
  });
}
