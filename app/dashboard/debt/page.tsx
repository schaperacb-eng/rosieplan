import DebtDashboard from "@/components/debt-dashboard";
import {
  buildAssetLoanContext,
  normalizeLinkedAsset,
  normalizeLinkedLoan,
} from "@/lib/assets/queries";
import {
  buildNetWorthSummaryFromRows,
  NET_WORTH_ASSET_SELECT,
} from "@/lib/assets/net-worth";
import { normalizeLoan } from "@/lib/loans/calculations";
import type { AssetLoanLink, LinkedAsset } from "@/lib/types/asset";
import type { Loan, LoanPayment } from "@/lib/types/loan";
import { requireUser } from "@/lib/supabase/auth";

export default async function DebtPage() {
  const { supabase, user } = await requireUser();

  const [
    { data: loansData, error: loansError },
    { data: paymentsData, error: paymentsError },
    { data: assetsData, error: assetsError },
    { data: assetLoansData, error: assetLoansError },
  ] = await Promise.all([
    supabase
      .from("loans")
      .select("*")
      .eq("user_id", user.id)
      .order("status", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("loan_payments")
      .select("*")
      .eq("user_id", user.id)
      .order("payment_date", { ascending: false }),
    supabase
      .from("assets")
      .select(NET_WORTH_ASSET_SELECT)
      .eq("user_id", user.id),
    supabase
      .from("asset_loans")
      .select("*")
      .eq("user_id", user.id),
  ]);

  if (loansError) {
    throw new Error(loansError.message);
  }

  if (paymentsError) {
    throw new Error(paymentsError.message);
  }

  if (assetsError) {
    throw new Error(assetsError.message);
  }

  if (assetLoansError) {
    throw new Error(assetLoansError.message);
  }

  const loans = (loansData ?? []).map((loan) =>
    normalizeLoan(loan as Record<string, unknown>),
  ) as Loan[];
  const payments = (paymentsData ?? []) as LoanPayment[];
  const linkedAssets = (assetsData ?? []).map((asset) =>
    normalizeLinkedAsset(asset as Record<string, unknown>),
  ) as LinkedAsset[];
  const linkedLoans = (loansData ?? []).map((loan) =>
    normalizeLinkedLoan(loan as Record<string, unknown>),
  );
  const assetLoans = (assetLoansData ?? []) as AssetLoanLink[];
  const context = buildAssetLoanContext({
    assetLoans,
    loans: linkedLoans,
    assets: linkedAssets,
  });
  const netWorthSummary = buildNetWorthSummaryFromRows({
    assetRows: (assetsData ?? []) as Record<string, unknown>[],
    loanRows: (loansData ?? []) as Record<string, unknown>[],
    assetLoans,
  });
  const linkedAssetsByLoanId = Object.fromEntries(
    [...context.assetIdsByLoanId.entries()].map(([loanId, assetIds]) => [
      loanId,
      assetIds
        .map((assetId) => context.assetsById.get(assetId))
        .filter((asset): asset is LinkedAsset => !!asset),
    ]),
  );

  return (
    <DebtDashboard
      loans={loans}
      payments={payments}
      netWorthSummary={netWorthSummary}
      linkedAssetsByLoanId={linkedAssetsByLoanId}
    />
  );
}
