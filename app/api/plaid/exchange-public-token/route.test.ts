import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/plaid/api-auth", () => ({
  getPlaidApiUser: vi.fn(),
}));

vi.mock("@/lib/plaid/gateway", () => ({
  createPlaidGateway: vi.fn(),
}));

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: vi.fn(),
}));

vi.mock("@/lib/plaid/sync-item", () => ({
  syncPlaidItem: vi.fn(),
}));

import { revalidatePath } from "next/cache";
import { getPlaidApiUser } from "@/lib/plaid/api-auth";
import { createPlaidGateway } from "@/lib/plaid/gateway";
import { createServiceClient } from "@/lib/supabase/service";
import { syncPlaidItem } from "@/lib/plaid/sync-item";
import { POST } from "@/app/api/plaid/exchange-public-token/route";

const ACCESS_TOKEN = "access-sandbox-do-not-leak";
const PUBLIC_TOKEN = "public-sandbox-abc";

function createFakeSupabase() {
  const calls: Array<Record<string, unknown>> = [];
  return {
    calls,
    from(table: string) {
      return {
        insert(payload: unknown) {
          calls.push({ op: "insert", table, payload });
          return {
            select() {
              const accountRows = [
                {
                  id: "acct-1",
                  name: "Plaid Checking",
                  mask: "0000",
                  account_kind: "checking",
                  subtype: "checking",
                },
              ];
              const promise = Promise.resolve({
                data: table === "financial_accounts" ? accountRows : null,
                error: null,
              });
              return Object.assign(promise, {
                single: () => Promise.resolve({ data: { id: "row-1" }, error: null }),
              });
            },
          };
        },
        delete() {
          return {
            eq() {
              return {
                eq() {
                  return Promise.resolve({ data: null, error: null });
                },
              };
            },
          };
        },
      };
    },
    rpc(fn: string, args: Record<string, unknown>) {
      calls.push({ op: "rpc", fn, args });
      return Promise.resolve({ data: "vault-1", error: null });
    },
  };
}

function request(body: unknown) {
  return new Request("http://localhost/api/plaid/exchange-public-token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/plaid/exchange-public-token", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requires a signed-in user", async () => {
    vi.mocked(getPlaidApiUser).mockResolvedValue({
      error: "You must be signed in to connect a bank.",
      status: 401,
    });

    const response = await POST(request({ public_token: PUBLIC_TOKEN }));
    expect(response.status).toBe(401);
    expect(createPlaidGateway).not.toHaveBeenCalled();
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("stores the token for the session user and returns no secrets", async () => {
    const supabase = createFakeSupabase();
    vi.mocked(getPlaidApiUser).mockResolvedValue({ userId: "user-real" });
    vi.mocked(createServiceClient).mockReturnValue(supabase as never);
    vi.mocked(syncPlaidItem).mockResolvedValue({
      ok: true,
      connectionStatus: "active",
      added: 2,
      modified: 0,
      removed: 0,
      error: null,
    });
    vi.mocked(createPlaidGateway).mockReturnValue({
      createLinkToken: async () => "link-sandbox-1",
      exchangePublicToken: async () => ({ accessToken: ACCESS_TOKEN, itemId: "item-plaid-1" }),
      fetchAccounts: async () => ({
        accounts: [
          {
            plaidAccountId: "acc-1",
            name: "Plaid Checking",
            officialName: null,
            mask: "0000",
            subtype: "checking",
            accountKind: "checking" as const,
            isoCurrencyCode: "USD",
            currentBalance: 110,
            availableBalance: 100,
            balanceLimit: null,
          },
        ],
        institutionId: "ins_109508",
        institutionName: "First Platypus Bank",
        consentExpirationTime: null,
      }),
      removeItem: async () => undefined,
      syncTransactions: async () => ({
        added: [],
        modified: [],
        removed: [],
        nextCursor: "cursor-1",
        hasMore: false,
        accounts: [],
      }),
    });

    const response = await POST(
      request({
        public_token: PUBLIC_TOKEN,
        user_id: "user-attacker",
        access_token: ACCESS_TOKEN,
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      item: {
        id: "row-1",
        institutionName: "First Platypus Bank",
        connectionStatus: "active",
      },
      accounts: [
        {
          id: "acct-1",
          name: "Plaid Checking",
          mask: "0000",
          accountKind: "checking",
          subtype: "checking",
        },
      ],
      sync: { added: 2, modified: 0, removed: 0, error: null },
    });
    const syncArgs = vi.mocked(syncPlaidItem).mock.calls[0]?.[0];
    expect(syncArgs?.userId).toBe("user-real");
    expect(syncArgs?.itemRowId).toBe("row-1");
    expect(syncArgs).not.toHaveProperty("accessToken");
    expect(JSON.stringify(body)).not.toContain(ACCESS_TOKEN);
    expect(JSON.stringify(body)).not.toContain(PUBLIC_TOKEN);
    expect(JSON.stringify(body)).not.toContain("user-attacker");
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard/accounts");

    const itemInsert = supabase.calls.find((call) => call.op === "insert" && call.table === "plaid_items");
    expect(itemInsert?.payload).toMatchObject({ user_id: "user-real" });
    const tokenCall = supabase.calls.find((call) => call.fn === "store_plaid_access_token");
    expect(tokenCall?.args).toMatchObject({ p_access_token: ACCESS_TOKEN });
  });

  it("rejects a body without a public token", async () => {
    vi.mocked(getPlaidApiUser).mockResolvedValue({ userId: "user-real" });
    const response = await POST(request({ user_id: "user-attacker" }));
    expect(response.status).toBe(400);
    expect(createServiceClient).not.toHaveBeenCalled();
  });
});
