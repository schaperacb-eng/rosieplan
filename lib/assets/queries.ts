import type {
  Asset,
  AssetLoanContext,
  AssetLoanLink,
  LinkedAsset,
  LinkedLoan,
} from "@/lib/types/asset";
import type { Loan } from "@/lib/types/loan";

export function normalizeLinkedLoan(record: Record<string, unknown>): LinkedLoan {
  return {
    id: String(record.id),
    name: String(record.name),
    lender: (record.lender as string | null) ?? null,
    debt_type: String(
      record.debt_type ??
        (record.loan_type === "vehicle"
          ? "auto_loan"
          : record.loan_type === "credit_line"
            ? "line_of_credit"
            : record.loan_type ?? "other"),
    ),
    current_balance: Number(record.current_balance ?? 0),
    status: String(record.status ?? "active"),
    annual_interest_rate: Number(
      record.annual_interest_rate ?? record.interest_rate ?? 0,
    ),
    regular_payment: Number(record.regular_payment ?? record.monthly_payment ?? 0),
    payment_frequency: String(record.payment_frequency ?? "monthly"),
    first_payment_date: (record.first_payment_date as string | null) ?? null,
    due_day: record.due_day !== null && record.due_day !== undefined
      ? Number(record.due_day)
      : null,
    planned_extra_payment: Number(record.planned_extra_payment ?? 0),
    balance_as_of_date: (record.balance_as_of_date as string | null) ?? null,
  };
}

export function normalizeAsset(record: Record<string, unknown>): Asset {
  return {
    id: String(record.id),
    user_id: String(record.user_id),
    name: String(record.name),
    asset_type: String(record.asset_type),
    current_value: Number(record.current_value ?? 0),
    purchase_price:
      record.purchase_price !== null && record.purchase_price !== undefined
        ? Number(record.purchase_price)
        : null,
    purchase_date: (record.purchase_date as string | null) ?? null,
    status: (record.status as Asset["status"]) ?? "active",
    notes: (record.notes as string | null) ?? null,
    created_at: String(record.created_at),
    updated_at: String(record.updated_at),
  };
}

export function normalizeLinkedAsset(record: Record<string, unknown>): LinkedAsset {
  return {
    id: String(record.id),
    name: String(record.name),
    asset_type: String(record.asset_type),
    status: (record.status as LinkedAsset["status"]) ?? "active",
  };
}

export function buildAssetLoanContext(input: {
  assetLoans: AssetLoanLink[];
  loans: LinkedLoan[];
  assets?: LinkedAsset[];
}): AssetLoanContext {
  const loansById = new Map(input.loans.map((loan) => [loan.id, loan]));
  const assetsById = new Map(
    (input.assets ?? []).map((asset) => [asset.id, asset]),
  );
  const loanIdsByAssetId = new Map<string, string[]>();
  const assetIdsByLoanId = new Map<string, string[]>();

  for (const link of input.assetLoans) {
    const assetLoanIds = loanIdsByAssetId.get(link.asset_id) ?? [];
    assetLoanIds.push(link.loan_id);
    loanIdsByAssetId.set(link.asset_id, assetLoanIds);

    const loanAssetIds = assetIdsByLoanId.get(link.loan_id) ?? [];
    loanAssetIds.push(link.asset_id);
    assetIdsByLoanId.set(link.loan_id, loanAssetIds);
  }

  return {
    assetLoans: input.assetLoans,
    loansById,
    assetsById,
    loanIdsByAssetId,
    assetIdsByLoanId,
  };
}

export function linkedLoansFromContext(
  assetId: string,
  context: AssetLoanContext,
): LinkedLoan[] {
  const loanIds = context.loanIdsByAssetId.get(assetId) ?? [];
  return loanIds
    .map((loanId) => context.loansById.get(loanId))
    .filter((loan): loan is LinkedLoan => !!loan);
}

export function linkedAssetsFromContext(
  loanId: string,
  context: AssetLoanContext,
): LinkedAsset[] {
  const assetIds = context.assetIdsByLoanId.get(loanId) ?? [];
  return assetIds
    .map((assetId) => context.assetsById.get(assetId))
    .filter((asset): asset is LinkedAsset => !!asset);
}

export function loansToLinkedLoans(loans: Loan[]): LinkedLoan[] {
  return loans.map((loan) =>
    normalizeLinkedLoan(loan as unknown as Record<string, unknown>),
  );
}
