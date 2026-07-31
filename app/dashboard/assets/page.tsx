import AssetsDashboard from "@/components/assets-dashboard";
import {
  buildAssetLoanContext,
  normalizeAsset,
  normalizeLinkedLoan,
} from "@/lib/assets/queries";
import { buildNetWorthSummaryFromRows } from "@/lib/assets/net-worth";
import { buildAssetsWithEquity } from "@/lib/assets/utils";
import type { AssetLoanLink } from "@/lib/types/asset";
import { requireUser } from "@/lib/supabase/auth";

export default async function AssetsPage() {
  const { supabase, user } = await requireUser();

  const [
    { data: assetsData, error: assetsError },
    { data: loansData, error: loansError },
    { data: assetLoansData, error: assetLoansError },
  ] = await Promise.all([
    supabase
      .from("assets")
      .select("*")
      .eq("user_id", user.id)
      .order("status", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("loans")
      .select(
        "id, name, lender, debt_type, loan_type, current_balance, status, annual_interest_rate, regular_payment, payment_frequency, first_payment_date, due_day, planned_extra_payment, interest_rate, monthly_payment, balance_as_of_date",
      )
      .eq("user_id", user.id)
      .order("name", { ascending: true }),
    supabase
      .from("asset_loans")
      .select("*")
      .eq("user_id", user.id),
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

  const assets = (assetsData ?? []).map((asset) =>
    normalizeAsset(asset as Record<string, unknown>),
  );
  const loans = (loansData ?? []).map((loan) =>
    normalizeLinkedLoan(loan as Record<string, unknown>),
  );
  const assetLoans = (assetLoansData ?? []) as AssetLoanLink[];
  const context = buildAssetLoanContext({ assetLoans, loans });
  const linkedLoanIdsByAssetId = Object.fromEntries(context.loanIdsByAssetId);

  return (
    <AssetsDashboard
      assetsWithEquity={buildAssetsWithEquity(assets, context)}
      summary={buildNetWorthSummaryFromRows({
        assetRows: (assetsData ?? []) as Record<string, unknown>[],
        loanRows: (loansData ?? []) as Record<string, unknown>[],
        assetLoans,
      })}
      loans={loans}
      linkedLoanIdsByAssetId={linkedLoanIdsByAssetId}
    />
  );
}
