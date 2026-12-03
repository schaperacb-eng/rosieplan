import { describe, expect, it } from "vitest";
import { PlaidConnectError } from "@/lib/plaid/errors";
import { createSupabasePlaidConnectionStore, type PlaidServiceClient } from "@/lib/plaid/store";

const ACCESS_TOKEN = "access-sandbox-stored";

type Call = { op: string; table?: string; fn?: string; payload?: unknown; args?: unknown; column?: string; value?: string };

function createFakeSupabase(options?: { insertError?: { message: string; code?: string } }) {
  const calls: Call[] = [];
  const supabase: PlaidServiceClient = {
    from(table) {
      return {
        insert(payload) {
          calls.push({ op: "insert", table, payload });
          return {
            select() {
              const rows = [
                {
                  id: "acct-1",
                  name: "Plaid Checking",
                  mask: "0000",
                  account_kind: "checking",
                  subtype: "checking",
                },
              ];
              const promise = Promise.resolve({
                data: table === "financial_accounts" ? rows : null,
                error: options?.insertError ?? null,
              });
              return Object.assign(promise, {
                single: () =>
                  Promise.resolve({
                    data: options?.insertError ? null : { id: "row-1" },
                    error: options?.insertError ?? null,
                  }),
              });
            },
          };
        },
        delete() {
          return {
            eq(column: string, value: string) {
              calls.push({ op: "delete", table, column, value });
              return {
                eq(column2: string, value2: string) {
                  calls.push({ op: "delete", table, column: column2, value: value2 });
                  return Promise.resolve({ data: null, error: null });
                },
              };
            },
          };
        },
      };
    },
    rpc(fn, args) {
      calls.push({ op: "rpc", fn, args });
      return Promise.resolve({ data: "vault-1", error: null });
    },
  };
  return { supabase, calls };
}

const item = {
  userId: "user-real",
  plaidItemId: "item-plaid-1",
  plaidInstitutionId: "ins_109508",
  institutionName: "First Platypus Bank",
  consentExpirationTime: null,
};

describe("createSupabasePlaidConnectionStore", () => {
  it("writes the signed-in user and stores the access token through the vault RPC", async () => {
    const { supabase, calls } = createFakeSupabase();
    const store = createSupabasePlaidConnectionStore(supabase, "user-real");

    const inserted = await store.insertItem(item);
    await store.storeAccessToken(inserted.id, ACCESS_TOKEN);
    const accounts = await store.insertAccounts([
      {
        userId: "user-real",
        plaidItemRowId: inserted.id,
        plaidAccountId: "acc-1",
        name: "Plaid Checking",
        officialName: null,
        mask: "0000",
        subtype: "checking",
        accountKind: "checking",
        isoCurrencyCode: "USD",
        currentBalance: 110,
        availableBalance: 100,
        balanceLimit: null,
      },
    ]);

    expect(inserted).toEqual({ id: "row-1" });
    expect(accounts[0]?.id).toBe("acct-1");
    expect(JSON.stringify(inserted)).not.toContain(ACCESS_TOKEN);
    expect(JSON.stringify(accounts)).not.toContain(ACCESS_TOKEN);

    const itemInsert = calls.find((call) => call.op === "insert" && call.table === "plaid_items");
    expect(itemInsert?.payload).toMatchObject({
      user_id: "user-real",
      connection_status: "pending_initial_sync",
      plaid_item_id: "item-plaid-1",
    });
    expect(itemInsert?.payload).not.toHaveProperty("access_token");
    expect(itemInsert?.payload).not.toHaveProperty("access_token_vault_id");

    expect(calls).toContainEqual({
      op: "rpc",
      fn: "store_plaid_access_token",
      args: {
        p_plaid_item_row_id: "row-1",
        p_access_token: ACCESS_TOKEN,
        p_secret_name: "plaid_item_row-1",
      },
    });
  });

  it("refuses to write a row for a different user", async () => {
    const { supabase } = createFakeSupabase();
    const store = createSupabasePlaidConnectionStore(supabase, "user-real");
    await expect(store.insertItem({ ...item, userId: "user-attacker" })).rejects.toBeInstanceOf(
      PlaidConnectError,
    );
  });

  it("maps a duplicate item to a conflict", async () => {
    const { supabase } = createFakeSupabase({
      insertError: { code: "23505", message: "duplicate key value" },
    });
    const store = createSupabasePlaidConnectionStore(supabase, "user-real");
    await expect(store.insertItem(item)).rejects.toMatchObject({ status: 409 });
  });

  it("deletes accounts before the item and clears the vault secret during rollback", async () => {
    const { supabase, calls } = createFakeSupabase();
    const store = createSupabasePlaidConnectionStore(supabase, "user-real");
    await store.rollback("row-1");

    expect(calls.map((call) => call.op === "rpc" ? call.fn : `${call.op}:${call.table}`)).toEqual([
      "delete_plaid_access_token",
      "delete:financial_accounts",
      "delete:financial_accounts",
      "delete:plaid_items",
      "delete:plaid_items",
    ]);
    expect(calls.some((call) => call.value === "user-real")).toBe(true);
  });
});
