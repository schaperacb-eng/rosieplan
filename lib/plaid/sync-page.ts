import type { MappedPlaidAccount } from "@/lib/plaid/map-account";
import { normalizeCurrencyCode } from "@/lib/plaid/normalize-transaction";

export type SyncTransaction = {
  transactionId: string;
  accountId: string;
  amount: number;
  isoCurrencyCode: string;
  date: string;
  authorizedDate: string | null;
  name: string;
  merchantName: string | null;
  pending: boolean;
  pendingTransactionId: string | null;
  categoryPrimary: string | null;
  categoryDetailed: string | null;
  datetime: string | null;
};

export type RemovedSyncTransaction = {
  transactionId: string;
  accountId: string;
};

export type PlaidSyncPage = {
  added: SyncTransaction[];
  modified: SyncTransaction[];
  removed: RemovedSyncTransaction[];
  nextCursor: string;
  hasMore: boolean;
  accounts: MappedPlaidAccount[];
};

export type PlaidTransactionInput = {
  transaction_id?: string | null;
  account_id?: string | null;
  amount?: number | null;
  iso_currency_code?: string | null;
  unofficial_currency_code?: string | null;
  date?: string | null;
  authorized_date?: string | null;
  name?: string | null;
  merchant_name?: string | null;
  pending?: boolean | null;
  pending_transaction_id?: string | null;
  datetime?: string | null;
  personal_finance_category?: {
    primary?: string | null;
    detailed?: string | null;
  } | null;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function clip(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

export function toSyncTransaction(transaction: PlaidTransactionInput): SyncTransaction | null {
  const transactionId = transaction.transaction_id?.trim() ?? "";
  const accountId = transaction.account_id?.trim() ?? "";
  const date = transaction.date?.trim() ?? "";
  if (!transactionId || !accountId || !DATE.test(date) || typeof transaction.amount !== "number") {
    return null;
  }

  const merchantName = transaction.merchant_name?.trim()
    ? clip(transaction.merchant_name.trim(), 200)
    : null;
  const name = clip(transaction.name?.trim() || merchantName || "Transaction", 500);
  const authorizedDate = transaction.authorized_date?.trim() ?? "";
  const categoryPrimary = transaction.personal_finance_category?.primary?.trim() || null;
  const categoryDetailed = transaction.personal_finance_category?.detailed?.trim() || null;
  const datetime = transaction.datetime?.trim() || null;

  return {
    transactionId: clip(transactionId, 200),
    accountId: clip(accountId, 200),
    amount: transaction.amount,
    isoCurrencyCode: normalizeCurrencyCode(
      transaction.iso_currency_code,
      transaction.unofficial_currency_code,
    ),
    date,
    authorizedDate: DATE.test(authorizedDate) ? authorizedDate : null,
    name,
    merchantName,
    pending: Boolean(transaction.pending),
    pendingTransactionId: transaction.pending_transaction_id?.trim()
      ? clip(transaction.pending_transaction_id.trim(), 200)
      : null,
    categoryPrimary,
    categoryDetailed,
    datetime,
  };
}

export function toRemovedSyncTransaction(transaction: {
  transaction_id?: string | null;
  account_id?: string | null;
}): RemovedSyncTransaction | null {
  const transactionId = transaction.transaction_id?.trim() ?? "";
  const accountId = transaction.account_id?.trim() ?? "";
  if (!transactionId || !accountId) {
    return null;
  }
  return { transactionId, accountId };
}
