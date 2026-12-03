import { describe, expect, it } from "vitest";
import { PlaidConnectError } from "@/lib/plaid/errors";
import { connectPlaidItem, toClientExchangeResponse } from "@/lib/plaid/connect-bank";
import type {
  ConnectPlaidItemResult,
  PlaidConnectionStore,
  PlaidGateway,
} from "@/lib/plaid/types";

const ACCESS_TOKEN = "access-sandbox-do-not-leak";
const PUBLIC_TOKEN = "public-sandbox-abc";

function createHarness(options?: { failAccounts?: boolean }) {
  const calls: string[] = [];
  let removed = false;
  const gateway: PlaidGateway = {
    createLinkToken: async () => "link-sandbox-1",
    exchangePublicToken: async (publicToken) => {
      calls.push(`exchange:${publicToken}`);
      return { accessToken: ACCESS_TOKEN, itemId: "item-plaid-1" };
    },
    fetchAccounts: async () => ({
      accounts: [
        {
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
      ],
      institutionId: "ins_109508",
      institutionName: "First Platypus Bank",
      consentExpirationTime: null,
    }),
    removeItem: async () => {
      removed = true;
    },
    syncTransactions: async () => ({
      added: [],
      modified: [],
      removed: [],
      nextCursor: "cursor-1",
      hasMore: false,
      accounts: [],
    }),
  };
  const store: PlaidConnectionStore = {
    async insertItem(item) {
      calls.push(`insert:${item.userId}:${item.plaidInstitutionId}:${item.institutionName}`);
      return { id: "row-1" };
    },
    async storeAccessToken(id, token) {
      calls.push(`token:${id}:${token}`);
    },
    async insertAccounts() {
      if (options?.failAccounts) {
        throw new PlaidConnectError("accounts failed", 500);
      }
      calls.push("accounts");
      return [
        {
          id: "acct-1",
          name: "Plaid Checking",
          mask: "0000",
          accountKind: "checking",
          subtype: "checking",
        },
      ];
    },
    async rollback(id) {
      calls.push(`rollback:${id}`);
    },
  };

  return {
    gateway,
    store,
    calls,
    wasRemoved: () => removed,
  };
}

describe("connectPlaidItem", () => {
  it("stores the access token for the signed-in user and leaves it out of the result", async () => {
    const harness = createHarness();
    const result = await connectPlaidItem({
      userId: "user-real",
      publicToken: PUBLIC_TOKEN,
      institutionFallback: { name: "Spoofed Bank", institutionId: "ins_other" },
      gateway: harness.gateway,
      store: harness.store,
    });

    expect(result).toEqual({
      item: {
        id: "row-1",
        institutionName: "First Platypus Bank",
        connectionStatus: "pending_initial_sync",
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
    });
    expect(harness.calls).toContain(`token:row-1:${ACCESS_TOKEN}`);
    expect(harness.calls).toContain(
      "insert:user-real:ins_109508:First Platypus Bank",
    );
    expect(harness.wasRemoved()).toBe(false);
    expect(JSON.stringify(result)).not.toContain(ACCESS_TOKEN);
    expect(JSON.stringify(result)).not.toContain(PUBLIC_TOKEN);
    expect(JSON.stringify(result)).not.toContain("Spoofed Bank");
  });

  it("uses Link metadata only when Plaid does not name the institution", async () => {
    const harness = createHarness();
    harness.gateway.fetchAccounts = async () => ({
      accounts: [],
      institutionId: "ins_109508",
      institutionName: null,
      consentExpirationTime: null,
    });

    await connectPlaidItem({
      userId: "user-real",
      publicToken: PUBLIC_TOKEN,
      institutionFallback: { name: "First Platypus Bank", institutionId: "ins_109508" },
      gateway: harness.gateway,
      store: harness.store,
    });

    expect(harness.calls[1]).toContain("First Platypus Bank");
  });

  it("rolls the row back and removes the Plaid item when account insert fails", async () => {
    const harness = createHarness({ failAccounts: true });
    await expect(
      connectPlaidItem({
        userId: "user-real",
        publicToken: PUBLIC_TOKEN,
        institutionFallback: null,
        gateway: harness.gateway,
        store: harness.store,
      }),
    ).rejects.toThrow(/accounts failed/);

    expect(harness.calls).toContain("rollback:row-1");
    expect(harness.wasRemoved()).toBe(true);
    expect(harness.calls.some((call) => call.startsWith("token:"))).toBe(true);
  });

  it("does not remove a Plaid item that is already saved", async () => {
    const harness = createHarness();
    harness.store.insertItem = async () => {
      throw new PlaidConnectError("This bank is already connected.", 409);
    };

    await expect(
      connectPlaidItem({
        userId: "user-real",
        publicToken: PUBLIC_TOKEN,
        institutionFallback: null,
        gateway: harness.gateway,
        store: harness.store,
      }),
    ).rejects.toMatchObject({ status: 409 });

    expect(harness.wasRemoved()).toBe(false);
  });

  it("whitelists client fields even if a result object is poisoned", () => {
    const poisoned = {
      item: {
        id: "row-1",
        institutionName: "First Platypus Bank",
        connectionStatus: "pending_initial_sync",
        access_token: ACCESS_TOKEN,
      },
      accounts: [
        {
          id: "acct-1",
          name: "Plaid Checking",
          mask: "0000",
          accountKind: "checking",
          subtype: "checking",
          public_token: PUBLIC_TOKEN,
        },
      ],
    } as unknown as ConnectPlaidItemResult;

    const client = toClientExchangeResponse(poisoned);
    expect(client.item).toEqual({
      id: "row-1",
      institutionName: "First Platypus Bank",
      connectionStatus: "pending_initial_sync",
    });
    expect(JSON.stringify(client)).not.toContain(ACCESS_TOKEN);
    expect(JSON.stringify(client)).not.toContain(PUBLIC_TOKEN);
  });
});
