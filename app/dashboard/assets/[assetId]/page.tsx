import AssetDetailsDashboard from "@/components/asset-details-dashboard";
import {
  buildAssetLoanContext,
  normalizeAsset,
  normalizeLinkedLoan,
} from "@/lib/assets/queries";
import { buildAssetsWithEquity } from "@/lib/assets/utils";
import type { AssetLoanLink } from "@/lib/types/asset";
import { requireUser } from "@/lib/supabase/auth";
import { notFound } from "next/navigation";

type AssetDetailsPageProps = {
  params: Promise<{ assetId: string }>;
};

export default async function AssetDetailsPage({ params }: AssetDetailsPageProps) {
  const { assetId } = await params;
  const { supabase, user } = await requireUser();

  const [
    { data: assetData, error: assetError },
    { data: loansData, error: loansError },
    { data: assetLoansData, error: assetLoansError },
  ] = await Promise.all([
    supabase
      .from("assets")
      .select("*")
      .eq("id", assetId)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("loans")
      .select(
        "id, name, lender, debt_type, loan_type, current_balance, status, annual_interest_rate, regular_payment, payment_frequency, first_payment_date, due_day, planned_extra_payment, interest_rate, monthly_payment, balance_as_of_date",
      )
      .eq("user_id", user.id),
    supabase
      .from("asset_loans")
      .select("*")
      .eq("user_id", user.id),
  ]);

  if (assetError) {
    throw new Error(assetError.message);
  }

  if (!assetData) {
    notFound();
  }

  if (loansError) {
    throw new Error(loansError.message);
  }

  if (assetLoansError) {
    throw new Error(assetLoansError.message);
  }

  const asset = normalizeAsset(assetData as Record<string, unknown>);
  const loans = (loansData ?? []).map((loan) =>
    normalizeLinkedLoan(loan as Record<string, unknown>),
  );
  const assetLoans = (assetLoansData ?? []) as AssetLoanLink[];
  const context = buildAssetLoanContext({ assetLoans, loans });
  const assetWithEquity = buildAssetsWithEquity([asset], context)[0];
  const linkedLoanIds = context.loanIdsByAssetId.get(asset.id) ?? [];

  return (
    <AssetDetailsDashboard
      asset={assetWithEquity}
      loans={loans}
      linkedLoanIds={linkedLoanIds}
    />
  );
}
