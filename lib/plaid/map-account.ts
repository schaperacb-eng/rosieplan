import { roundMoneyOrNull } from "@/lib/plaid/normalize-transaction";
import type { AccountKind } from "@/lib/types/financial-account";

export type PlaidAccountInput = {
  account_id?: string | null;
  name?: string | null;
  official_name?: string | null;
  mask?: string | null;
  type?: string | null;
  subtype?: string | null;
  balances?: {
    iso_currency_code?: string | null;
    unofficial_currency_code?: string | null;
    current?: number | null;
    available?: number | null;
    limit?: number | null;
  } | null;
};

export type MappedPlaidAccount = {
  plaidAccountId: string;
  name: string;
  officialName: string | null;
  mask: string | null;
  subtype: string | null;
  accountKind: AccountKind;
  isoCurrencyCode: string;
  currentBalance: number | null;
  availableBalance: number | null;
  balanceLimit: number | null;
};

const CHECKING_SUBTYPES = new Set([
  "checking",
  "cash management",
  "limited purpose checking",
]);

const SAVINGS_SUBTYPES = new Set(["savings", "money market", "cd"]);

function normalizeLabel(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function clip(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

export function mapAccountKind(
  type: string | null | undefined,
  subtype: string | null | undefined,
): AccountKind {
  const normalizedSubtype = normalizeLabel(subtype);
  const normalizedType = normalizeLabel(type);

  if (CHECKING_SUBTYPES.has(normalizedSubtype)) {
    return "checking";
  }
  if (SAVINGS_SUBTYPES.has(normalizedSubtype)) {
    return "savings";
  }
  if (normalizedSubtype === "credit card" || normalizedType === "credit") {
    return "credit_card";
  }
  if (normalizedSubtype === "cash" || normalizedType === "cash") {
    return "cash";
  }
  return "other";
}

export function accountKindLabel(kind: string): string {
  switch (kind) {
    case "checking":
      return "Checking";
    case "savings":
      return "Savings";
    case "credit_card":
      return "Credit card";
    case "cash":
      return "Cash";
    default:
      return "Other";
  }
}

function mapCurrency(
  balances: PlaidAccountInput["balances"],
): string {
  const code = balances?.iso_currency_code || balances?.unofficial_currency_code || "USD";
  const normalized = code.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(normalized) ? normalized : "USD";
}

export function mapPlaidAccount(account: PlaidAccountInput): MappedPlaidAccount | null {
  const plaidAccountId = account.account_id?.trim() ?? "";
  if (!plaidAccountId) {
    return null;
  }

  const officialName = account.official_name?.trim()
    ? clip(account.official_name.trim(), 200)
    : null;
  const name = clip(account.name?.trim() || officialName || "Account", 200);
  const mask = account.mask?.trim() ? clip(account.mask.trim(), 10) : null;
  const subtype = account.subtype?.trim() ? clip(account.subtype.trim(), 64) : null;

  return {
    plaidAccountId: clip(plaidAccountId, 200),
    name,
    officialName,
    mask,
    subtype,
    accountKind: mapAccountKind(account.type, account.subtype),
    isoCurrencyCode: mapCurrency(account.balances),
    currentBalance: roundMoneyOrNull(account.balances?.current),
    availableBalance: roundMoneyOrNull(account.balances?.available),
    balanceLimit: roundMoneyOrNull(account.balances?.limit),
  };
}

export function dedupePlaidAccounts(accounts: PlaidAccountInput[]): MappedPlaidAccount[] {
  const byId = new Map<string, MappedPlaidAccount>();
  for (const account of accounts) {
    const mapped = mapPlaidAccount(account);
    if (mapped) {
      byId.set(mapped.plaidAccountId, mapped);
    }
  }
  return [...byId.values()];
}
