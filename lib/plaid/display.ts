export function formatMoney(amount: number, currencyCode = "USD"): string {
  const currency = /^[A-Z]{3}$/.test(currencyCode) ? currencyCode : "USD";
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
}

export function amountToneClass(amount: number): string {
  return amount < 0 ? "font-semibold text-rosie-600" : "font-semibold text-sage-700";
}

/**
 * Stored transaction amounts keep Plaid's sign (positive = money out).
 * The screen shows the opposite, matching the rest of RosiePlan: spending is
 * negative and pink, money in is positive and sage. Account balances are not
 * transaction amounts and should not be passed through this.
 */
export function displayTransactionAmount(storedAmount: number): number {
  return -storedAmount;
}

export function formatTransactionDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) {
    return isoDate;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function formatPlaidCategory(category: { primary?: string | null; detailed?: string | null } | null): string | null {
  const raw = category?.detailed || category?.primary;
  if (!raw) {
    return null;
  }
  const words = raw.toLowerCase().split("_").filter(Boolean);
  if (words.length === 0) {
    return null;
  }
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}
