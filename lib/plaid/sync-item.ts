import "server-only";

import type { SyncAccount, StoredSyncTransaction } from "@/lib/plaid/apply-sync";
import { describePlaidFailure, PlaidConnectError } from "@/lib/plaid/errors";
import type { PlaidGateway } from "@/lib/plaid/types";
import { applySavedRulesAndCommit, settlePendingBudgetItems } from "@/lib/plaid/commit-review";
import { runTransactionSync } from "@/lib/plaid/sync-loop";
import {
  balancesForAccounts,
  readPlaidAccessToken,
  saveConnectionSyncStatus,
  saveSyncChanges,
  type PlaidSyncClient,
} from "@/lib/plaid/sync-store";
import type { PlaidConnectionStatus } from "@/lib/types/financial-account";
import type { AccountKind } from "@/lib/types/financial-account";
import type { SupabaseClient } from "@supabase/supabase-js";

export type SyncSummary = {
  ok: boolean;
  connectionStatus: PlaidConnectionStatus;
  added: number;
  modified: number;
  removed: number;
  error: string | null;
};

const ITEM_COLUMNS = "id, transactions_cursor, connection_status";
const ACCOUNT_COLUMNS = "id, plaid_account_id, account_kind";
const TRANSACTION_COLUMNS =
  "id, financial_account_id, external_transaction_id, amount, iso_currency_code, transaction_date, authorized_date, merchant_name, original_description, provider_lifecycle, removal_reason, provider_personal_finance_category, provider_pending_transaction_id, supersedes_imported_transaction_id, superseded_by_imported_transaction_id, review_status, ledger_disposition, category_id, needs_review, last_provider_modified_at";

function asAccountKind(value: string): AccountKind {
  if (
    value === "checking" ||
    value === "savings" ||
    value === "credit_card" ||
    value === "cash" ||
    value === "other"
  ) {
    return value;
  }
  return "other";
}

function asTransactions(data: unknown): StoredSyncTransaction[] {
  if (!Array.isArray(data)) {
    return [];
  }
  return data.flatMap((row) => {
    if (!row || typeof row !== "object") {
      return [];
    }
    const record = row as Record<string, unknown>;
    if (typeof record.id !== "string" || typeof record.external_transaction_id !== "string") {
      return [];
    }
    const category = record.provider_personal_finance_category;
    const lifecycle = record.provider_lifecycle;
    return [
      {
        id: record.id,
        financialAccountId: String(record.financial_account_id),
        externalTransactionId: record.external_transaction_id,
        amount: Number(record.amount),
        isoCurrencyCode: typeof record.iso_currency_code === "string" ? record.iso_currency_code : "USD",
        transactionDate: String(record.transaction_date),
        authorizedDate: typeof record.authorized_date === "string" ? record.authorized_date : null,
        merchantName: typeof record.merchant_name === "string" ? record.merchant_name : null,
        originalDescription:
          typeof record.original_description === "string" ? record.original_description : "Transaction",
        providerLifecycle:
          lifecycle === "pending" || lifecycle === "posted" || lifecycle === "removed" ? lifecycle : "posted",
        removalReason: typeof record.removal_reason === "string" ? record.removal_reason : null,
        category:
          category && typeof category === "object" && "primary" in category
            ? {
                primary: String((category as { primary?: unknown }).primary ?? ""),
                detailed:
                  typeof (category as { detailed?: unknown }).detailed === "string"
                    ? String((category as { detailed?: unknown }).detailed)
                    : null,
              }
            : null,
        providerPendingTransactionId:
          typeof record.provider_pending_transaction_id === "string"
            ? record.provider_pending_transaction_id
            : null,
        supersedesId:
          typeof record.supersedes_imported_transaction_id === "string"
            ? record.supersedes_imported_transaction_id
            : null,
        supersededById:
          typeof record.superseded_by_imported_transaction_id === "string"
            ? record.superseded_by_imported_transaction_id
            : null,
        reviewStatus: typeof record.review_status === "string" ? record.review_status : "unreviewed",
        ledgerDisposition:
          typeof record.ledger_disposition === "string" ? record.ledger_disposition : "none",
        categoryId: typeof record.category_id === "string" ? record.category_id : null,
        needsReview: Boolean(record.needs_review),
        lastProviderModifiedAt:
          typeof record.last_provider_modified_at === "string" ? record.last_provider_modified_at : null,
        isNew: false,
      },
    ];
  });
}

async function loadItem(supabase: PlaidSyncClient, itemRowId: string, userId: string) {
  const result = await supabase
    .from("plaid_items")
    .select(ITEM_COLUMNS)
    .eq("id", itemRowId)
    .eq("user_id", userId);
  if (result.error) {
    throw new PlaidConnectError(result.error.message, 500);
  }
  const rows = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
  const row = rows[0] as { transactions_cursor?: string | null; connection_status?: string } | undefined;
  if (!row) {
    return null;
  }
  return {
    cursor: row.transactions_cursor?.trim() ? row.transactions_cursor : null,
    connectionStatus: row.connection_status ?? "pending_initial_sync",
  };
}

async function loadAccounts(
  supabase: PlaidSyncClient,
  itemRowId: string,
  userId: string,
): Promise<SyncAccount[]> {
  const result = await supabase
    .from("financial_accounts")
    .select(ACCOUNT_COLUMNS)
    .eq("plaid_item_id", itemRowId)
    .eq("user_id", userId);
  if (result.error) {
    throw new PlaidConnectError(result.error.message, 500);
  }
  if (!Array.isArray(result.data)) {
    return [];
  }
  return result.data.flatMap((row) => {
    const record = row as { id?: string; plaid_account_id?: string | null; account_kind?: string };
    if (!record.id || !record.plaid_account_id) {
      return [];
    }
    return [
      {
        id: record.id,
        plaidAccountId: record.plaid_account_id,
        accountKind: asAccountKind(record.account_kind ?? "other"),
      },
    ];
  });
}

async function loadExisting(
  supabase: PlaidSyncClient,
  userId: string,
  externalIds: string[],
): Promise<StoredSyncTransaction[]> {
  if (externalIds.length === 0) {
    return [];
  }
  const result = await supabase
    .from("imported_transactions")
    .select(TRANSACTION_COLUMNS)
    .eq("user_id", userId)
    .in("external_transaction_id", externalIds);
  if (result.error) {
    throw new PlaidConnectError(result.error.message, 500);
  }
  return asTransactions(result.data);
}

export async function syncPlaidItem(input: {
  supabase: PlaidSyncClient;
  gateway: PlaidGateway;
  userId: string;
  itemRowId: string;
}): Promise<SyncSummary> {
  const item = await loadItem(input.supabase, input.itemRowId, input.userId);
  if (!item) {
    throw new PlaidConnectError("Bank connection not found.", 404);
  }
  if (item.connectionStatus === "disconnected" || item.connectionStatus === "revoked") {
    throw new PlaidConnectError("This bank is disconnected.", 409);
  }

  const accounts = await loadAccounts(input.supabase, input.itemRowId, input.userId);
  let accessToken: string;
  try {
    accessToken = await readPlaidAccessToken(input.supabase, input.itemRowId);
  } catch (error) {
    const failure = describePlaidFailure(error);
    await saveConnectionSyncStatus(input.supabase, input.itemRowId, input.userId, {
      connectionStatus: "error",
      lastSyncError: failure.message,
      succeeded: false,
    });
    return {
      ok: false,
      connectionStatus: "error",
      added: 0,
      modified: 0,
      removed: 0,
      error: failure.message,
    };
  }

  try {
    const result = await runTransactionSync({
      initialCursor: item.cursor,
      accounts,
      fetchPage: (cursor) => input.gateway.syncTransactions(accessToken, cursor),
      loadExisting: (externalIds) => loadExisting(input.supabase, input.userId, externalIds),
      nextId: () => crypto.randomUUID(),
      savePage: (page) =>
        saveSyncChanges(input.supabase, input.userId, input.itemRowId, {
          changed: page.changed,
          cursor: page.cursor,
          balances: balancesForAccounts(accounts, page.balances),
        }),
    });

    if (!result.cursor) {
      const message = "Transactions are not ready yet. Use Sync now again in a minute.";
      await saveConnectionSyncStatus(input.supabase, input.itemRowId, input.userId, {
        connectionStatus: "pending_initial_sync",
        lastSyncError: message,
        succeeded: false,
      });
      return {
        ok: false,
        connectionStatus: "pending_initial_sync",
        added: result.added,
        modified: result.modified,
        removed: result.removed,
        error: message,
      };
    }

    await settlePendingBudgetItems(input.supabase as unknown as SupabaseClient, input.userId);
    await applySavedRulesAndCommit(
      input.supabase as unknown as SupabaseClient,
      input.userId,
    ).catch(() => {
      // Review tables may not be applied yet. The transactions themselves are already saved.
    });
    await saveConnectionSyncStatus(input.supabase, input.itemRowId, input.userId, {
      connectionStatus: "active",
      lastSyncError: null,
      succeeded: true,
    });
    return {
      ok: true,
      connectionStatus: "active",
      added: result.added,
      modified: result.modified,
      removed: result.removed,
      error: null,
    };
  } catch (error) {
    const failure = describePlaidFailure(error);
    const connectionStatus: PlaidConnectionStatus =
      failure.plaidErrorCode === "ITEM_LOGIN_REQUIRED" ? "login_required" : "error";
    await saveConnectionSyncStatus(input.supabase, input.itemRowId, input.userId, {
      connectionStatus,
      lastSyncError: failure.message,
      succeeded: false,
    });
    return {
      ok: false,
      connectionStatus,
      added: 0,
      modified: 0,
      removed: 0,
      error: failure.message,
    };
  }
}
