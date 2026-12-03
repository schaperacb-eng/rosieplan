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

/** Pending and posted rows both create a budget actual. Removed rows do not. */
export function shouldWriteBudgetItem(providerLifecycle: string): boolean {
  return providerLifecycle === "posted" || providerLifecycle === "pending";
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/** How much one bank charge adds to a planned line. Income stays positive; a refund reduces an expense. */
export function chargeContribution(storedAmount: number, lineType: string): number {
  return bankImportBudgetAmounts(storedAmount, lineType === "income" ? "income" : "expense").actualAmount;
}

/**
 * Hand-typed actuals stay stored as entered. Linked bank charges are added on top
 * for display and budget math. No links leaves the stored actual unchanged.
 *
 * A non-zero linked total also marks the display copy cleared so the bank amount
 * hits the balance. The database `paid` flag and the typed actual are not changed.
 * `linkedBankCleared` tells the forecast to keep any unpaid remainder planned.
 */
export function overlayLinkedSpend<T extends { actual_amount: number | null; paid?: boolean }>(
  item: T,
  linkedSum: number | undefined,
): T & { paid?: boolean; linkedBankCleared?: boolean } {
  if (linkedSum == null || Number.isNaN(linkedSum)) {
    return item;
  }
  const manual = item.actual_amount == null ? 0 : Number(item.actual_amount);
  const actual_amount = roundMoney(manual + linkedSum);
  if (linkedSum === 0) {
    return { ...item, actual_amount };
  }
  return {
    ...item,
    actual_amount,
    paid: true,
    linkedBankCleared: true,
  };
}

export type SpendLink = { budgetItemId: string; importId: string };
export type SpendImport = {
  id: string;
  amount: number;
  providerLifecycle: string;
  supersededById: string | null;
};
export type SpendTarget = { id: string; type: string; source: string | null };

/** Sum of live pending and posted charges applied to each planned line. */
export function sumLinkedSpend(
  targets: SpendTarget[],
  links: SpendLink[],
  imports: SpendImport[],
): Record<string, number> {
  const targetById = new Map(targets.map((target) => [target.id, target]));
  const importById = new Map(imports.map((row) => [row.id, row]));
  const totals = new Map<string, number>();
  for (const link of links) {
    const target = targetById.get(link.budgetItemId);
    const row = importById.get(link.importId);
    if (!target || target.source === "bank_import" || !row) {
      continue;
    }
    if (row.supersededById || row.providerLifecycle === "removed") {
      continue;
    }
    if (row.providerLifecycle !== "pending" && row.providerLifecycle !== "posted") {
      continue;
    }
    totals.set(
      link.budgetItemId,
      (totals.get(link.budgetItemId) ?? 0) + chargeContribution(row.amount, target.type),
    );
  }
  const result: Record<string, number> = {};
  for (const [id, total] of totals) {
    result[id] = roundMoney(total);
  }
  return result;
}

export type BankImportSnapshot = {
  id: string;
  providerLifecycle: "pending" | "posted" | "removed";
  removalReason: string | null;
  amount: number;
  transactionDate: string;
  categoryId: string | null;
};

export type PostedSuccessor = {
  id: string;
  supersedesId: string;
  amount: number;
  transactionDate: string;
  categoryId: string | null;
};

export type LinkedBudgetItem = {
  id: string;
  importedTransactionId: string;
  type: "income" | "expense";
  actualAmount: number;
  transactionDate: string | null;
  month: string;
};

export type BudgetFollowUpMove = {
  budgetItemId: string;
  fromImportId: string;
  toImportId: string;
  actualAmount: number;
  transactionDate: string;
  month: string;
  categoryId: string | null;
};

export type BudgetFollowUpRefresh = {
  budgetItemId: string;
  actualAmount: number;
  transactionDate: string;
  month: string;
};

export type PendingBudgetFollowUp = {
  moves: BudgetFollowUpMove[];
  drops: string[];
  refreshes: BudgetFollowUpRefresh[];
  markCommitted: Array<{ importId: string; categoryId: string | null }>;
};

function sameMoney(left: number, right: number): boolean {
  return Math.abs(left - right) < 0.001;
}

/**
 * Pending budget rows follow the bank. A posted replacement keeps the same
 * budget row and amount. A pending charge that disappears is dropped.
 */
export function planPendingBudgetFollowUp(
  items: LinkedBudgetItem[],
  importsById: Map<string, BankImportSnapshot>,
  successorsByPendingId: Map<string, PostedSuccessor>,
): PendingBudgetFollowUp {
  const plan: PendingBudgetFollowUp = {
    moves: [],
    drops: [],
    refreshes: [],
    markCommitted: [],
  };
  const destinationIds = new Set(
    items.map((item) => item.importedTransactionId),
  );

  for (const item of items) {
    const source = importsById.get(item.importedTransactionId);
    if (!source) {
      continue;
    }
    const successor = successorsByPendingId.get(source.id);
    if (successor && successor.id !== source.id) {
      if (destinationIds.has(successor.id)) {
        plan.drops.push(item.id);
        continue;
      }
      const amounts = bankImportBudgetAmounts(successor.amount, item.type);
      plan.moves.push({
        budgetItemId: item.id,
        fromImportId: source.id,
        toImportId: successor.id,
        actualAmount: amounts.actualAmount,
        transactionDate: successor.transactionDate,
        month: monthKeyFromTransactionDate(successor.transactionDate),
        categoryId: successor.categoryId ?? source.categoryId,
      });
      plan.markCommitted.push({
        importId: successor.id,
        categoryId: successor.categoryId ?? source.categoryId,
      });
      continue;
    }
    if (source.providerLifecycle === "removed" && source.removalReason !== "superseded_by_posted") {
      plan.drops.push(item.id);
      continue;
    }
    if (source.providerLifecycle === "removed") {
      continue;
    }
    const amounts = bankImportBudgetAmounts(source.amount, item.type);
    const month = monthKeyFromTransactionDate(source.transactionDate);
    if (
      !sameMoney(amounts.actualAmount, item.actualAmount) ||
      source.transactionDate !== item.transactionDate ||
      month !== item.month
    ) {
      plan.refreshes.push({
        budgetItemId: item.id,
        actualAmount: amounts.actualAmount,
        transactionDate: source.transactionDate,
        month,
      });
    }
    if (source.providerLifecycle === "posted") {
      plan.markCommitted.push({
        importId: source.id,
        categoryId: source.categoryId,
      });
    }
  }

  return plan;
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
