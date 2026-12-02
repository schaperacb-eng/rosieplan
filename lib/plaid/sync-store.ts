import type { StoredSyncTransaction } from "@/lib/plaid/apply-sync";
import { PlaidConnectError, safeDbMessage } from "@/lib/plaid/errors";
import type { MappedPlaidAccount } from "@/lib/plaid/map-account";
import type { SyncAccount } from "@/lib/plaid/apply-sync";
import type { PlaidConnectionStatus } from "@/lib/types/financial-account";

type DbError = { message: string; code?: string } | null;
type DbResult<T> = { data: T; error: DbError };

type Filter = {
  eq: (column: string, value: string) => Filter;
  in: (column: string, values: string[]) => Filter;
  then: PromiseLike<DbResult<unknown>>["then"];
};

export type PlaidSyncClient = {
  from: (table: string) => {
    select: (columns: string) => Filter;
    insert: (values: unknown) => PromiseLike<DbResult<unknown>>;
    update: (values: unknown) => {
      eq: (column: string, value: string) => {
        eq: (column: string, value: string) => PromiseLike<DbResult<unknown>>;
      };
    };
  };
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<DbResult<unknown>>;
};

const SAVE_FAILED = "Transactions could not be saved.";

function fail(error: { message: string }, fallback: string): never {
  throw new PlaidConnectError(safeDbMessage(error.message, fallback), 500);
}

function categoryPayload(category: StoredSyncTransaction["category"]) {
  if (!category) {
    return null;
  }
  return { primary: category.primary, detailed: category.detailed };
}

function coreColumns(row: StoredSyncTransaction, includeLinks: boolean) {
  return {
    amount: row.amount,
    iso_currency_code: row.isoCurrencyCode,
    transaction_date: row.transactionDate,
    authorized_date: row.authorizedDate,
    merchant_name: row.merchantName,
    original_description: row.originalDescription,
    provider_lifecycle: row.providerLifecycle,
    removal_reason: row.removalReason,
    provider_personal_finance_category: categoryPayload(row.category),
    provider_pending_transaction_id: row.providerPendingTransactionId,
    last_provider_modified_at: row.lastProviderModifiedAt,
    needs_review: row.needsReview,
    category_id: row.categoryId,
    supersedes_imported_transaction_id: includeLinks ? row.supersedesId : null,
    superseded_by_imported_transaction_id: includeLinks ? row.supersededById : null,
    updated_at: new Date().toISOString(),
  };
}

async function insertRows(
  supabase: PlaidSyncClient,
  userId: string,
  rows: StoredSyncTransaction[],
  includeLinks: boolean,
) {
  if (rows.length === 0) {
    return;
  }
  const { error } = await supabase.from("imported_transactions").insert(
    rows.map((row) => ({
      id: row.id,
      user_id: userId,
      financial_account_id: row.financialAccountId,
      provider: "plaid",
      external_transaction_id: row.externalTransactionId,
      review_status: row.reviewStatus,
      ledger_disposition: row.ledgerDisposition,
      ...coreColumns(row, includeLinks),
    })),
  );
  if (error) {
    fail(error, SAVE_FAILED);
  }
}

async function updateRow(
  supabase: PlaidSyncClient,
  userId: string,
  row: StoredSyncTransaction,
  includeLinks: boolean,
) {
  const { error } = await supabase
    .from("imported_transactions")
    .update({
      ...coreColumns(row, includeLinks),
      review_status: row.reviewStatus,
    })
    .eq("id", row.id)
    .eq("user_id", userId);
  if (error) {
    fail(error, SAVE_FAILED);
  }
}

export async function readPlaidAccessToken(
  supabase: PlaidSyncClient,
  itemRowId: string,
): Promise<string> {
  const { data, error } = await supabase.rpc("get_plaid_access_token", {
    p_plaid_item_row_id: itemRowId,
  });
  if (error || typeof data !== "string" || data.trim().length === 0) {
    throw new PlaidConnectError(
      error ? safeDbMessage(error.message, "The bank connection could not be read.") : "The bank connection has no access token.",
      500,
    );
  }
  return data;
}

export async function saveSyncChanges(
  supabase: PlaidSyncClient,
  userId: string,
  itemRowId: string,
  change: {
    changed: StoredSyncTransaction[];
    cursor: string;
    balances: Array<{
      financialAccountId: string;
      currentBalance: number | null;
      availableBalance: number | null;
      balanceLimit: number | null;
    }>;
  },
) {
  const fresh = change.changed.filter((row) => row.isNew);
  const existing = change.changed.filter((row) => !row.isNew);
  await insertRows(
    supabase,
    userId,
    fresh.filter((row) => !row.supersedesId),
    false,
  );
  await insertRows(
    supabase,
    userId,
    fresh.filter((row) => row.supersedesId),
    true,
  );
  for (const row of existing) {
    await updateRow(supabase, userId, row, false);
  }
  for (const row of change.changed) {
    if (!row.supersededById && !(row.supersedesId && !row.isNew)) {
      continue;
    }
    await updateRow(supabase, userId, row, true);
  }

  const cursorResult = await supabase
    .from("plaid_items")
    .update({
      transactions_cursor: change.cursor,
      updated_at: new Date().toISOString(),
    })
    .eq("id", itemRowId)
    .eq("user_id", userId);
  if (cursorResult.error) {
    fail(cursorResult.error, SAVE_FAILED);
  }

  const balanceUpdatedAt = new Date().toISOString();
  for (const balance of change.balances) {
    const result = await supabase
      .from("financial_accounts")
      .update({
        current_balance: balance.currentBalance,
        available_balance: balance.availableBalance,
        balance_limit: balance.balanceLimit,
        balance_updated_at: balanceUpdatedAt,
        updated_at: balanceUpdatedAt,
      })
      .eq("id", balance.financialAccountId)
      .eq("user_id", userId);
    if (result.error) {
      fail(result.error, SAVE_FAILED);
    }
  }
}

export function balancesForAccounts(
  accounts: SyncAccount[],
  plaidAccounts: MappedPlaidAccount[],
) {
  const byPlaidId = new Map(accounts.map((account) => [account.plaidAccountId, account.id]));
  return plaidAccounts.flatMap((account) => {
    const financialAccountId = byPlaidId.get(account.plaidAccountId);
    if (!financialAccountId) {
      return [];
    }
    return [
      {
        financialAccountId,
        currentBalance: account.currentBalance,
        availableBalance: account.availableBalance,
        balanceLimit: account.balanceLimit,
      },
    ];
  });
}

export async function saveConnectionSyncStatus(
  supabase: PlaidSyncClient,
  itemRowId: string,
  userId: string,
  status: {
    connectionStatus: PlaidConnectionStatus;
    lastSyncError: string | null;
    succeeded: boolean;
  },
) {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("plaid_items")
    .update({
      connection_status: status.connectionStatus,
      last_sync_error: status.lastSyncError,
      last_sync_error_at: status.lastSyncError ? now : null,
      last_successful_sync_at: status.succeeded ? now : undefined,
      reauth_required_at: status.connectionStatus === "login_required" ? now : null,
      updated_at: now,
    })
    .eq("id", itemRowId)
    .eq("user_id", userId);
  if (error) {
    fail(error, "The bank connection could not be updated.");
  }
}
