import { describe, expect, it } from "vitest";
import {
  connectionStatusDetail,
  connectionStatusLabel,
  shouldShowSandboxHint,
} from "@/lib/plaid/connection-status";
import { groupPlaidConnections, loadPlaidConnections } from "@/lib/plaid/load-connections";
import type { PlaidConnectionReader } from "@/lib/plaid/load-connections";

describe("connection status", () => {
  it("labels a newly linked item as connected and shows the sandbox hint outside production", () => {
    expect(connectionStatusLabel("pending_initial_sync")).toBe("Connected");
    expect(connectionStatusDetail("pending_initial_sync")).toMatch(/not been imported/);
    expect(shouldShowSandboxHint(undefined)).toBe(true);
    expect(shouldShowSandboxHint(" Sandbox ")).toBe(true);
    expect(shouldShowSandboxHint("production")).toBe(false);
  });
});

describe("groupPlaidConnections", () => {
  it("groups accounts under their institution and keeps orphans visible", () => {
    const grouped = groupPlaidConnections(
      [
        {
          id: "item-b",
          institution_name: "Second Bank",
          connection_status: "active",
          last_sync_error: null,
        },
        {
          id: "item-a",
          institution_name: "  First Platypus Bank ",
          connection_status: "pending_initial_sync",
          last_sync_error: null,
        },
      ],
      [
        {
          id: "acct-2",
          plaid_item_id: "item-a",
          name: "Plaid Saving",
          official_name: null,
          mask: "1111",
          account_kind: "savings",
          subtype: "savings",
          iso_currency_code: "USD",
          is_hidden: false,
          current_balance: 210,
          available_balance: 200,
        },
        {
          id: "acct-1",
          plaid_item_id: "item-a",
          name: "Plaid Checking",
          official_name: "Official Checking",
          mask: "0000",
          account_kind: "checking",
          subtype: "checking",
          iso_currency_code: "USD",
          is_hidden: false,
          current_balance: 110,
          available_balance: 100,
        },
        {
          id: "acct-orphan",
          plaid_item_id: null,
          name: "Loose Card",
          official_name: null,
          mask: "3333",
          account_kind: "credit_card",
          subtype: "credit card",
          iso_currency_code: "USD",
          is_hidden: true,
          current_balance: null,
          available_balance: null,
        },
      ],
    );

    expect(grouped.map((institution) => institution.institutionName)).toEqual([
      "First Platypus Bank",
      "Second Bank",
      "Connected institution",
    ]);
    expect(grouped[0]?.accounts.map((account) => account.name)).toEqual([
      "Plaid Checking",
      "Plaid Saving",
    ]);
    expect(grouped[2]?.accounts[0]?.isHidden).toBe(true);
  });
});

describe("loadPlaidConnections", () => {
  it("queries only the signed-in user's Plaid accounts", async () => {
    const filters: Array<{ table: string; column: string; value: string }> = [];
    const supabase: PlaidConnectionReader = {
      from(table) {
        return {
          select() {
            const api = {
              eq(column: string, value: string) {
                filters.push({ table, column, value });
                return api;
              },
              order() {
                if (table === "plaid_items_client") {
                  return Promise.resolve({
                    data: [
                      {
                        id: "item-1",
                        institution_name: "First Platypus Bank",
                        connection_status: "pending_initial_sync",
                      },
                    ],
                    error: null,
                  });
                }
                return Promise.resolve({
                  data: [
                    {
                      id: "acct-1",
                      plaid_item_id: "item-1",
                      name: "Plaid Checking",
                      official_name: null,
                      mask: "0000",
                      account_kind: "checking",
                      subtype: "checking",
                      iso_currency_code: "USD",
                      is_hidden: false,
                    },
                  ],
                  error: null,
                });
              },
            };
            return api;
          },
        };
      },
    };

    const loaded = await loadPlaidConnections(supabase, "user-a");
    expect(filters).toEqual([
      { table: "plaid_items_client", column: "user_id", value: "user-a" },
      { table: "financial_accounts", column: "user_id", value: "user-a" },
      { table: "financial_accounts", column: "source", value: "plaid" },
    ]);
    expect(loaded.error).toBeNull();
    expect(loaded.institutions[0]?.accounts[0]?.name).toBe("Plaid Checking");
  });

  it("returns a setup error instead of an empty list when the tables are missing", async () => {
    const supabase: PlaidConnectionReader = {
      from() {
        return {
          select() {
            return {
              eq() {
                return this;
              },
              order() {
                return Promise.resolve({
                  data: null,
                  error: {
                    message: 'Could not find the table public.plaid_items_client in the schema cache',
                  },
                });
              },
            };
          },
        };
      },
    };

    const loaded = await loadPlaidConnections(supabase, "user-a");
    expect(loaded.institutions).toEqual([]);
    expect(loaded.error).toMatch(/Bank tables are not available/);
  });
});
