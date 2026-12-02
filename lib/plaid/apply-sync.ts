import { normalizePlaidAmount } from "@/lib/plaid/normalize-transaction";
import type { RemovedSyncTransaction, SyncTransaction } from "@/lib/plaid/sync-page";
import type { AccountKind } from "@/lib/types/financial-account";

export type SyncAccount = {
  id: string;
  plaidAccountId: string;
  accountKind: AccountKind;
};

export type StoredSyncTransaction = {
  id: string;
  financialAccountId: string;
  externalTransactionId: string;
  amount: number;
  isoCurrencyCode: string;
  transactionDate: string;
  authorizedDate: string | null;
  merchantName: string | null;
  originalDescription: string;
  providerLifecycle: "pending" | "posted" | "removed";
  removalReason: string | null;
  category: { primary: string; detailed: string | null } | null;
  providerPendingTransactionId: string | null;
  supersedesId: string | null;
  supersededById: string | null;
  reviewStatus: string;
  ledgerDisposition: string;
  categoryId: string | null;
  needsReview: boolean;
  lastProviderModifiedAt: string | null;
  isNew: boolean;
};

export type SyncCounts = {
  added: number;
  modified: number;
  removed: number;
};

type ApplySyncPageInput = {
  accounts: SyncAccount[];
  existing: StoredSyncTransaction[];
  added: SyncTransaction[];
  modified: SyncTransaction[];
  removed: RemovedSyncTransaction[];
  nextId?: () => string;
};

function categoryOf(transaction: SyncTransaction): StoredSyncTransaction["category"] {
  if (!transaction.categoryPrimary) {
    return null;
  }
  return {
    primary: transaction.categoryPrimary,
    detailed: transaction.categoryDetailed,
  };
}

function key(accountId: string, externalId: string): string {
  return `${accountId}:${externalId}`;
}

export function applySyncPage(input: ApplySyncPageInput): {
  transactions: StoredSyncTransaction[];
  changed: StoredSyncTransaction[];
  counts: SyncCounts;
} {
  let sequence = 0;
  const nextId = input.nextId ?? (() => `txn-${++sequence}`);
  const accounts = new Map(input.accounts.map((account) => [account.plaidAccountId, account]));
  const rows = new Map<string, StoredSyncTransaction>();
  for (const row of input.existing) {
    rows.set(key(row.financialAccountId, row.externalTransactionId), { ...row, isNew: false });
  }
  const changed = new Map<string, StoredSyncTransaction>();
  const counts: SyncCounts = { added: 0, modified: 0, removed: 0 };

  const remember = (row: StoredSyncTransaction) => {
    const rowKey = key(row.financialAccountId, row.externalTransactionId);
    rows.set(rowKey, row);
    changed.set(row.id, row);
  };

  const upsert = (transaction: SyncTransaction, fromModified: boolean) => {
    const account = accounts.get(transaction.accountId);
    if (!account) {
      return;
    }
    const amount = normalizePlaidAmount(transaction.amount, account.accountKind);
    const existing = rows.get(key(account.id, transaction.transactionId));
    const providerLifecycle = transaction.pending ? "pending" : "posted";
    const description = transaction.name || "Transaction";

    if (!existing) {
      const created: StoredSyncTransaction = {
        id: nextId(),
        financialAccountId: account.id,
        externalTransactionId: transaction.transactionId,
        amount,
        isoCurrencyCode: transaction.isoCurrencyCode,
        transactionDate: transaction.date,
        authorizedDate: transaction.authorizedDate,
        merchantName: transaction.merchantName,
        originalDescription: description,
        providerLifecycle,
        removalReason: null,
        category: categoryOf(transaction),
        providerPendingTransactionId: transaction.pendingTransactionId,
        supersedesId: null,
        supersededById: null,
        reviewStatus: "unreviewed",
        ledgerDisposition: "none",
        categoryId: null,
        needsReview: false,
        lastProviderModifiedAt: transaction.datetime,
        isNew: true,
      };
      remember(created);
      linkPending(created, transaction.pendingTransactionId, amount);
      counts.added += 1;
      return;
    }

    const amountChanged = existing.amount !== amount;
    const updated: StoredSyncTransaction = {
      ...existing,
      amount,
      isoCurrencyCode: transaction.isoCurrencyCode,
      transactionDate: transaction.date,
      authorizedDate: transaction.authorizedDate,
      merchantName: transaction.merchantName,
      originalDescription: description,
      providerLifecycle:
        existing.providerLifecycle === "removed" && existing.removalReason === "superseded_by_posted"
          ? existing.providerLifecycle
          : providerLifecycle,
      category: categoryOf(transaction),
      providerPendingTransactionId:
        transaction.pendingTransactionId ?? existing.providerPendingTransactionId,
      lastProviderModifiedAt: transaction.datetime ?? existing.lastProviderModifiedAt,
      needsReview:
        existing.needsReview ||
        (amountChanged && existing.ledgerDisposition !== "none"),
      categoryId: existing.categoryId ?? null,
    };
    remember(updated);
    linkPending(updated, transaction.pendingTransactionId, amount);
    if (fromModified || existing) {
      counts.modified += 1;
    }
  };

  function linkPending(
    posted: StoredSyncTransaction,
    pendingTransactionId: string | null,
    postedAmount: number,
  ) {
    if (!pendingTransactionId || posted.providerLifecycle === "pending") {
      return;
    }
    const pending = rows.get(key(posted.financialAccountId, pendingTransactionId));
    if (!pending || pending.id === posted.id) {
      return;
    }
    posted.supersedesId = pending.id;
    posted.providerPendingTransactionId = pendingTransactionId;
    if (pending.supersededById === posted.id && pending.providerLifecycle === "removed") {
      remember(posted);
      return;
    }
    const amountUnchanged = pending.amount === postedAmount;
    if (amountUnchanged && pending.reviewStatus !== "unreviewed" && posted.reviewStatus === "unreviewed") {
      posted.reviewStatus = pending.reviewStatus;
      posted.categoryId = pending.categoryId ?? null;
    }
    if (pending.ledgerDisposition !== "none") {
      posted.needsReview = true;
    }
    pending.supersededById = posted.id;
    pending.providerLifecycle = "removed";
    pending.removalReason = "superseded_by_posted";
    remember(posted);
    remember(pending);
  }

  for (const transaction of input.added) {
    upsert(transaction, false);
  }
  for (const transaction of input.modified) {
    upsert(transaction, true);
  }
  for (const transaction of input.removed) {
    const account = accounts.get(transaction.accountId);
    if (!account) {
      continue;
    }
    const existing = rows.get(key(account.id, transaction.transactionId));
    if (!existing || existing.providerLifecycle === "removed") {
      continue;
    }
    existing.providerLifecycle = "removed";
    existing.removalReason = existing.removalReason ?? "provider_removed";
    if (existing.ledgerDisposition !== "none") {
      existing.needsReview = true;
    }
    remember(existing);
    counts.removed += 1;
  }

  return {
    transactions: [...rows.values()],
    changed: [...changed.values()],
    counts,
  };
}

/** Rows a person should see: not removed and not replaced by a posted transaction. */
export function isVisibleTransaction(transaction: {
  providerLifecycle: string;
  supersededById: string | null;
}): boolean {
  return transaction.supersededById == null && transaction.providerLifecycle !== "removed";
}
