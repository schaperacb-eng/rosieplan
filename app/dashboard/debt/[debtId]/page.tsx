import DebtDetailsDashboard from "@/components/debt-details-dashboard";
import {
  buildAssetLoanContext,
  linkedAssetsFromContext,
  normalizeLinkedAsset,
} from "@/lib/assets/queries";
import { normalizeLoan } from "@/lib/loans/calculations";
import type { AssetLoanLink } from "@/lib/types/asset";
import type {
  Loan,
  LoanAdjustment,
  LoanPayment,
  LoanPaymentBudgetLink,
} from "@/lib/types/loan";
import { requireUser } from "@/lib/supabase/auth";
import { notFound } from "next/navigation";

type DebtDetailsPageProps = {
  params: Promise<{ debtId: string }>;
};

export default async function DebtDetailsPage({ params }: DebtDetailsPageProps) {
  const { debtId } = await params;
  const { supabase, user } = await requireUser();

  const [
    { data: loanData, error: loanError },
    { data: paymentsData, error: paymentsError },
    { data: adjustmentsData, error: adjustmentsError },
    { data: assetsData, error: assetsError },
    { data: assetLoansData, error: assetLoansError },
  ] = await Promise.all([
    supabase
      .from("loans")
      .select("*")
      .eq("id", debtId)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("loan_payments")
      .select("*")
      .eq("loan_id", debtId)
      .eq("user_id", user.id)
      .order("payment_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("loan_adjustments")
      .select("*")
      .eq("loan_id", debtId)
      .eq("user_id", user.id)
      .order("adjustment_date", { ascending: false }),
    supabase
      .from("assets")
      .select("id, name, asset_type, status")
      .eq("user_id", user.id),
    supabase
      .from("asset_loans")
      .select("*")
      .eq("user_id", user.id),
  ]);

  if (loanError) {
    throw new Error(loanError.message);
  }

  if (!loanData) {
    notFound();
  }

  if (paymentsError) {
    throw new Error(paymentsError.message);
  }

  if (adjustmentsError) {
    throw new Error(adjustmentsError.message);
  }

  if (assetsError) {
    throw new Error(assetsError.message);
  }

  if (assetLoansError) {
    throw new Error(assetLoansError.message);
  }

  const linkedAssets = linkedAssetsFromContext(
    debtId,
    buildAssetLoanContext({
      assetLoans: (assetLoansData ?? []) as AssetLoanLink[],
      loans: [],
      assets: (assetsData ?? []).map((asset) =>
        normalizeLinkedAsset(asset as Record<string, unknown>),
      ),
    }),
  );

  const payments = (paymentsData ?? []) as LoanPayment[];
  const budgetItemIds = payments
    .map((payment) => payment.budget_item_id)
    .filter((id): id is string => !!id);

  const budgetLinks: Record<string, LoanPaymentBudgetLink> = {};

  if (budgetItemIds.length > 0) {
    const { data: budgetItemsData, error: budgetItemsError } = await supabase
      .from("budget_items")
      .select("id, budget_id, budgets(month)")
      .in("id", budgetItemIds)
      .eq("user_id", user.id);

    if (budgetItemsError) {
      throw new Error(budgetItemsError.message);
    }

    for (const item of budgetItemsData ?? []) {
      const budget = item.budgets as { month: string } | { month: string }[] | null;
      const month = Array.isArray(budget) ? budget[0]?.month : budget?.month;
      if (month) {
        budgetLinks[item.id] = {
          budgetItemId: item.id,
          budgetMonth: month,
        };
      }
    }
  }

  return (
    <DebtDetailsDashboard
      loan={normalizeLoan(loanData as Record<string, unknown>) as Loan}
      payments={payments}
      adjustments={(adjustmentsData ?? []) as LoanAdjustment[]}
      budgetLinks={budgetLinks}
      linkedAssets={linkedAssets}
    />
  );
}
