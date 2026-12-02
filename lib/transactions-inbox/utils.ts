import { formatCurrency } from "@/lib/budget/utils";
import type {
  MockInboxTransaction,
  MockSplitLine,
  TransactionInboxTab,
  TransactionReviewStatus,
} from "@/lib/types/transaction-inbox-ui";

export function formatInboxAmount(amount: number): string {
  return formatCurrency(amount);
}

export function formatInboxDate(isoDate: string): string {
  const date = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function getReviewStatusLabel(status: TransactionReviewStatus): string {
  switch (status) {
    case "needs_review":
      return "Needs review";
    case "reviewed":
      return "Reviewed";
    case "transfer":
      return "Transfer";
    case "excluded":
      return "Excluded";
    default:
      return status;
  }
}

export function countNeedsReview(transactions: MockInboxTransaction[]): number {
  return transactions.filter((transaction) => transaction.reviewStatus === "needs_review")
    .length;
}

export function filterTransactionsByTab(
  transactions: MockInboxTransaction[],
  tab: TransactionInboxTab,
): MockInboxTransaction[] {
  switch (tab) {
    case "needs_review":
      return transactions.filter((t) => t.reviewStatus === "needs_review");
    case "reviewed":
      return transactions.filter((t) => t.reviewStatus === "reviewed");
    case "transfers":
      return transactions.filter((t) => t.reviewStatus === "transfer");
    case "excluded":
      return transactions.filter((t) => t.reviewStatus === "excluded");
    case "all":
      return transactions;
    default:
      return transactions;
  }
}

export function getTabCounts(transactions: MockInboxTransaction[]): Record<
  TransactionInboxTab,
  number
> {
  return {
    needs_review: filterTransactionsByTab(transactions, "needs_review").length,
    reviewed: filterTransactionsByTab(transactions, "reviewed").length,
    transfers: filterTransactionsByTab(transactions, "transfers").length,
    excluded: filterTransactionsByTab(transactions, "excluded").length,
    all: transactions.length,
  };
}

export function parseSplitAmount(value: string): number {
  const trimmed = value.trim();
  if (trimmed === "") {
    return NaN;
  }

  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function sumSplitLines(lines: MockSplitLine[]): number {
  return lines.reduce((total, line) => {
    const amount = parseSplitAmount(line.amount);
    return total + (Number.isNaN(amount) ? 0 : amount);
  }, 0);
}

export function amountsMatchTransactionTotal(
  transactionAmount: number,
  lines: MockSplitLine[],
  tolerance = 0.001,
): boolean {
  const splitTotal = sumSplitLines(lines);
  return Math.abs(splitTotal - transactionAmount) <= tolerance;
}

export function splitRemainingAmount(
  transactionAmount: number,
  lines: MockSplitLine[],
): number {
  return transactionAmount - sumSplitLines(lines);
}

export function createSplitLineId(): string {
  return `split-${crypto.randomUUID()}`;
}
