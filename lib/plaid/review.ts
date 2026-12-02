export type AssignmentKind = "expense" | "income" | "transfer" | "excluded";

export type CategoryChoice = {
  id: string;
  name: string;
  categoryType: "income" | "expense" | "both";
};

export type PlannedBudgetLine = {
  id: string;
  name: string;
  category: string;
  type: string;
  budgetAmount: number;
  actualAmount: number | null;
  loanId: string | null;
  month: string;
};

export function monthKeyFromTransactionDate(date: string): string {
  const match = /^(\d{4})-(\d{2})-\d{2}/.exec(date);
  if (!match) {
    throw new Error("Transaction date is invalid.");
  }
  return `${match[1]}-${match[2]}-01`;
}

export function normalizeMerchantKey(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function merchantLabel(merchantName: string | null, description: string): string {
  const merchant = merchantName?.trim();
  return merchant || description.trim() || "Unknown merchant";
}

export function budgetItemTypeFor(
  storedAmount: number,
  categoryType: CategoryChoice["categoryType"],
): "income" | "expense" {
  if (categoryType === "income") {
    return "income";
  }
  if (categoryType === "expense") {
    return "expense";
  }
  return storedAmount < 0 ? "income" : "expense";
}

export function absoluteMoney(amount: number): number {
  return Math.round(Math.abs(amount) * 100) / 100;
}

/**
 * New bank rows add actual spending and do not add a second planned budget amount.
 * Budget lines store income and expenses as positive amounts. A refund (stored
 * amount negative) assigned to an expense category is a negative actual so it
 * reduces that category instead of counting as more spending.
 */
export function bankImportBudgetAmounts(
  storedAmount: number,
  type: "income" | "expense",
): {
  budgetAmount: number;
  actualAmount: number;
} {
  const magnitude = absoluteMoney(storedAmount);
  return {
    budgetAmount: 0,
    actualAmount: type === "expense" && storedAmount < 0 ? -magnitude : magnitude,
  };
}

export function shouldWriteBudgetItem(providerLifecycle: string): boolean {
  return providerLifecycle === "posted";
}

export type MatchActualDecision =
  | { ok: true; nextActual: number | null }
  | { ok: false; error: string };

/**
 * Never add the bank amount on top of a hand-entered actual.
 * Empty actuals are filled. Equal actuals are left alone. Different actuals
 * change only when the user explicitly replaces them.
 */
export function decideMatchActual(
  existingActual: number | null,
  storedAmount: number,
  replace: boolean,
): MatchActualDecision {
  const bankAmount = absoluteMoney(storedAmount);
  if (existingActual == null) {
    return { ok: true, nextActual: bankAmount };
  }
  const current = absoluteMoney(existingActual);
  if (Math.abs(current - bankAmount) < 0.01) {
    return { ok: true, nextActual: null };
  }
  if (!replace) {
    return {
      ok: false,
      error:
        "That planned line already has an amount entered by hand. Matching will not add the bank amount on top of it. Choose replace to use the bank amount instead.",
    };
  }
  return { ok: true, nextActual: bankAmount };
}

export function matchLineBlockReason(line: PlannedBudgetLine): string | null {
  if (line.loanId) {
    return "Loan payments stay on the budget page so the loan balance does not get out of sync.";
  }
  if (line.type === "savings") {
    return "Savings transfers stay on the budget page. Mark this bank transaction as a transfer instead.";
  }
  return null;
}

export type MerchantRule = {
  id: string;
  merchantNormalized: string;
  assignmentKind: AssignmentKind;
  categoryId: string | null;
  categoryName: string | null;
};

export function findMerchantRule(
  rules: MerchantRule[],
  merchantName: string | null,
  description: string,
): MerchantRule | null {
  const key = normalizeMerchantKey(merchantLabel(merchantName, description));
  if (!key) {
    return null;
  }
  return rules.find((rule) => rule.merchantNormalized === key) ?? null;
}

export function isInboxTransaction(transaction: {
  reviewStatus: string;
  providerLifecycle: string;
  supersededById: string | null;
}): boolean {
  return (
    transaction.reviewStatus === "unreviewed" &&
    transaction.providerLifecycle !== "removed" &&
    transaction.supersededById == null
  );
}
