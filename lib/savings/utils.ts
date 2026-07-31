import type { BudgetItem } from "@/lib/types/budget";
import {
  getProjectedEffectiveAmount,
  normalizeTransactionDate,
  sortItemsByTransactionDate,
} from "@/lib/budget/utils";
import type {
  SavingsAccount,
  SavingsAccountSummary,
  SavingsActivityRow,
  SavingsDirection,
  SavingsPageSummary,
} from "@/lib/types/savings";

export const savingsDirectionOptions: {
  value: SavingsDirection;
  label: string;
}[] = [
  { value: "to_savings", label: "Transfer to Savings" },
  { value: "from_savings", label: "Transfer from Savings" },
];

export function normalizeSavingsDirection(
  direction: string | null | undefined,
): SavingsDirection | null {
  if (direction === "to_savings" || direction === "to") {
    return "to_savings";
  }

  if (direction === "from_savings" || direction === "from") {
    return "from_savings";
  }

  return null;
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

export function getSavingsDirectionLabel(direction: SavingsDirection | null): string {
  if (!direction) {
    return "—";
  }

  return (
    savingsDirectionOptions.find((option) => option.value === direction)?.label ??
    direction
  );
}

export function isSavingsTransferItem(item: BudgetItem): boolean {
  return (
    item.type === "savings" &&
    item.savings_account_id !== null &&
    normalizeSavingsDirection(item.savings_direction) !== null
  );
}

export function isIncompleteSavingsItem(item: BudgetItem): boolean {
  return item.type === "savings" && !isSavingsTransferItem(item);
}

export function getSavingsTransferAmount(item: BudgetItem): number {
  return getProjectedEffectiveAmount(item);
}

export function getSavingsTransferInAmount(item: BudgetItem): number {
  if (
    !isSavingsTransferItem(item) ||
    normalizeSavingsDirection(item.savings_direction) !== "to_savings"
  ) {
    return 0;
  }

  return getSavingsTransferAmount(item);
}

export function getSavingsTransferOutAmount(item: BudgetItem): number {
  if (
    !isSavingsTransferItem(item) ||
    normalizeSavingsDirection(item.savings_direction) !== "from_savings"
  ) {
    return 0;
  }

  return getSavingsTransferAmount(item);
}

export function getClearedSavingsTransferInAmount(item: BudgetItem): number {
  if (!item.paid) {
    return 0;
  }

  return getSavingsTransferInAmount(item);
}

export function getClearedSavingsTransferOutAmount(item: BudgetItem): number {
  if (!item.paid) {
    return 0;
  }

  return getSavingsTransferOutAmount(item);
}

export function getUpcomingSavingsTransferInAmount(item: BudgetItem): number {
  if (item.paid) {
    return 0;
  }

  return getSavingsTransferInAmount(item);
}

export function getUpcomingSavingsTransferOutAmount(item: BudgetItem): number {
  if (item.paid) {
    return 0;
  }

  return getSavingsTransferOutAmount(item);
}

export function filterSavingsItemsForAccount(
  items: BudgetItem[],
  accountId: string,
): BudgetItem[] {
  return items.filter(
    (item) => item.type === "savings" && item.savings_account_id === accountId,
  );
}

export function buildSavingsActivityRows(
  startingBalance: number,
  items: BudgetItem[],
): SavingsActivityRow[] {
  const sortedItems = sortItemsByTransactionDate(
    items.filter(
      (item) =>
        isSavingsTransferItem(item) &&
        (getSavingsTransferInAmount(item) > 0 ||
          getSavingsTransferOutAmount(item) > 0),
    ),
  );

  let projectedRunningBalance = startingBalance;

  return sortedItems.map((item) => {
    const transferIn = getSavingsTransferInAmount(item);
    const transferOut = getSavingsTransferOutAmount(item);

    projectedRunningBalance += transferIn - transferOut;

    return {
      item,
      transferIn,
      transferOut,
      cleared: item.paid,
      runningBalance: projectedRunningBalance,
    };
  });
}

export function buildSavingsAccountSummary(
  account: SavingsAccount,
  items: BudgetItem[],
): SavingsAccountSummary {
  const accountItems = filterSavingsItemsForAccount(items, account.id);
  const transferItems = accountItems.filter(isSavingsTransferItem);
  const startingBalance = Number(account.beginning_balance);

  const clearedTransfersIn = transferItems.reduce(
    (sum, item) => sum + getClearedSavingsTransferInAmount(item),
    0,
  );
  const clearedTransfersOut = transferItems.reduce(
    (sum, item) => sum + getClearedSavingsTransferOutAmount(item),
    0,
  );
  const upcomingTransfersIn = transferItems.reduce(
    (sum, item) => sum + getUpcomingSavingsTransferInAmount(item),
    0,
  );
  const upcomingTransfersOut = transferItems.reduce(
    (sum, item) => sum + getUpcomingSavingsTransferOutAmount(item),
    0,
  );

  const currentBalance =
    startingBalance + clearedTransfersIn - clearedTransfersOut;
  const projectedBalance =
    currentBalance + upcomingTransfersIn - upcomingTransfersOut;

  return {
    account,
    startingBalance,
    clearedTransfersIn,
    clearedTransfersOut,
    upcomingTransfersIn,
    upcomingTransfersOut,
    currentBalance,
    projectedBalance,
    activityRows: buildSavingsActivityRows(startingBalance, accountItems),
  };
}

export function buildSavingsPageSummary(
  accounts: SavingsAccount[],
  items: BudgetItem[],
): SavingsPageSummary {
  const summaries = accounts.map((account) =>
    buildSavingsAccountSummary(account, items),
  );

  return summaries.reduce(
    (totals, summary) => ({
      currentSavingsBalance:
        totals.currentSavingsBalance + summary.currentBalance,
      projectedSavingsBalance:
        totals.projectedSavingsBalance + summary.projectedBalance,
      clearedTransfersIn:
        totals.clearedTransfersIn + summary.clearedTransfersIn,
      clearedTransfersOut:
        totals.clearedTransfersOut + summary.clearedTransfersOut,
      upcomingTransfersIn:
        totals.upcomingTransfersIn + summary.upcomingTransfersIn,
      upcomingTransfersOut:
        totals.upcomingTransfersOut + summary.upcomingTransfersOut,
    }),
    {
      currentSavingsBalance: 0,
      projectedSavingsBalance: 0,
      clearedTransfersIn: 0,
      clearedTransfersOut: 0,
      upcomingTransfersIn: 0,
      upcomingTransfersOut: 0,
    },
  );
}

export function calculateSavingsAccountCurrentBalance(
  beginningBalance: number,
  items: BudgetItem[],
  accountId: string,
): number {
  const transferItems = filterSavingsItemsForAccount(items, accountId).filter(
    isSavingsTransferItem,
  );
  const clearedTransfersIn = transferItems.reduce(
    (sum, item) => sum + getClearedSavingsTransferInAmount(item),
    0,
  );
  const clearedTransfersOut = transferItems.reduce(
    (sum, item) => sum + getClearedSavingsTransferOutAmount(item),
    0,
  );

  return Number(beginningBalance) + clearedTransfersIn - clearedTransfersOut;
}

export function formatTransactionDate(date: string | null): string {
  if (!date) {
    return "—";
  }

  const dateKey = normalizeTransactionDate(date);
  const [year, month, day] = dateKey.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
