import { PlaidConnectError, safeDbMessage } from "@/lib/plaid/errors";
import type {
  NewFinancialAccount,
  NewPlaidItem,
  PlaidConnectionStore,
  StoredFinancialAccount,
} from "@/lib/plaid/types";

type DbError = { message: string; code?: string } | null;

type DbResult<T> = { data: T; error: DbError };

type InsertSelect = PromiseLike<DbResult<unknown>> & {
  single: () => PromiseLike<DbResult<{ id: string } | null>>;
};

type TableQuery = {
  insert: (values: unknown) => {
    select: (columns: string) => InsertSelect;
  };
  delete: () => {
    eq: (
      column: string,
      value: string,
    ) => {
      eq: (column: string, value: string) => PromiseLike<DbResult<unknown>>;
    };
  };
};

export type PlaidServiceClient = {
  from: (table: string) => TableQuery;
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<DbResult<unknown>>;
};

const SAVE_FAILED = "The bank connection could not be saved.";

function isUniqueViolation(error: { message: string; code?: string }): boolean {
  return error.code === "23505" || /duplicate key|unique constraint/i.test(error.message);
}

function dbFailure(error: { message: string; code?: string }, fallback: string): PlaidConnectError {
  if (isUniqueViolation(error)) {
    return new PlaidConnectError("This bank is already connected.", 409);
  }
  return new PlaidConnectError(safeDbMessage(error.message, fallback), 500);
}

function assertOwner(actualUserId: string, boundUserId: string): void {
  if (actualUserId !== boundUserId) {
    throw new PlaidConnectError("Refusing to save a bank connection for a different user.", 403);
  }
}

export function createSupabasePlaidConnectionStore(
  supabase: PlaidServiceClient,
  userId: string,
): PlaidConnectionStore {
  return {
    async insertItem(item: NewPlaidItem) {
      assertOwner(item.userId, userId);
      const { data, error } = await supabase
        .from("plaid_items")
        .insert({
          user_id: userId,
          plaid_item_id: item.plaidItemId,
          plaid_institution_id: item.plaidInstitutionId,
          institution_name: item.institutionName,
          connection_status: "pending_initial_sync",
          consent_expiration_time: item.consentExpirationTime,
        })
        .select("id")
        .single();

      if (error) {
        throw dbFailure(error, SAVE_FAILED);
      }
      if (!data?.id) {
        throw new PlaidConnectError(SAVE_FAILED, 500);
      }
      return { id: data.id };
    },

    async storeAccessToken(plaidItemRowId: string, accessToken: string) {
      const { error } = await supabase.rpc("store_plaid_access_token", {
        p_plaid_item_row_id: plaidItemRowId,
        p_access_token: accessToken,
        p_secret_name: `plaid_item_${plaidItemRowId}`,
      });
      if (error) {
        throw dbFailure(error, SAVE_FAILED);
      }
    },

    async insertAccounts(accounts: NewFinancialAccount[]) {
      if (accounts.length === 0) {
        return [];
      }

      for (const account of accounts) {
        assertOwner(account.userId, userId);
      }

      const { data, error } = await supabase
        .from("financial_accounts")
        .insert(
          accounts.map((account) => ({
            user_id: userId,
            household_id: null,
            name: account.name,
            account_kind: account.accountKind,
            source: "plaid",
            plaid_item_id: account.plaidItemRowId,
            plaid_account_id: account.plaidAccountId,
            official_name: account.officialName,
            mask: account.mask,
            subtype: account.subtype,
            iso_currency_code: account.isoCurrencyCode,
            is_hidden: false,
            current_balance: account.currentBalance,
            available_balance: account.availableBalance,
            balance_limit: account.balanceLimit,
            balance_updated_at: new Date().toISOString(),
          })),
        )
        .select("id, name, mask, account_kind, subtype");

      if (error) {
        throw dbFailure(error, SAVE_FAILED);
      }

      if (!Array.isArray(data)) {
        throw new PlaidConnectError(SAVE_FAILED, 500);
      }

      return data.map((row) => {
        const account = row as {
          id?: string;
          name?: string;
          mask?: string | null;
          account_kind?: string;
          subtype?: string | null;
        };
        if (!account.id || !account.name) {
          throw new PlaidConnectError(SAVE_FAILED, 500);
        }
        return {
          id: account.id,
          name: account.name,
          mask: account.mask ?? null,
          accountKind: account.account_kind ?? "other",
          subtype: account.subtype ?? null,
        } satisfies StoredFinancialAccount;
      });
    },

    async rollback(plaidItemRowId: string) {
      const tokenResult = await supabase.rpc("delete_plaid_access_token", {
        p_plaid_item_row_id: plaidItemRowId,
      });
      if (tokenResult.error) {
        throw dbFailure(tokenResult.error, "The bank connection could not be removed.");
      }

      const accountsResult = await supabase
        .from("financial_accounts")
        .delete()
        .eq("plaid_item_id", plaidItemRowId)
        .eq("user_id", userId);
      if (accountsResult.error) {
        throw dbFailure(accountsResult.error, "The bank connection could not be removed.");
      }

      const itemResult = await supabase
        .from("plaid_items")
        .delete()
        .eq("id", plaidItemRowId)
        .eq("user_id", userId);
      if (itemResult.error) {
        throw dbFailure(itemResult.error, "The bank connection could not be removed.");
      }
    },
  };
}
