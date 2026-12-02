import type { AccountKind } from "@/lib/types/financial-account";

/** Round half away from zero to cents without binary float drift. */
export function roundMoney(value: number): number {
  const scaled = Number(`${value}e2`);
  const rounded = value < 0 ? -Math.round(Math.abs(scaled)) : Math.round(scaled);
  return Number(`${rounded}e-2`);
}

export function roundMoneyOrNull(value: number | null | undefined): number | null {
  if (value == null || Number.isNaN(value)) {
    return null;
  }
  return roundMoney(value);
}

/**
 * Plaid's amount sign already matches RosiePlan for depository and credit accounts:
 * positive is money out or a card purchase, negative is money in or a card credit.
 * See docs/bank-integration-schema-design.md §3.3.
 */
export function normalizePlaidAmount(plaidAmount: number, accountKind: AccountKind): number {
  switch (accountKind) {
    case "checking":
    case "savings":
    case "cash":
    case "credit_card":
    case "other":
      return roundMoney(plaidAmount);
  }
}

export function normalizeCurrencyCode(
  isoCurrencyCode: string | null | undefined,
  unofficialCurrencyCode?: string | null,
): string {
  const code = (isoCurrencyCode || unofficialCurrencyCode || "USD").trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : "USD";
}
