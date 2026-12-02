import { describe, expect, it } from "vitest";
import type { PlaidClient } from "plaid";
import type { PlaidConfig } from "@/lib/plaid/config";
import { createPlaidGateway } from "@/lib/plaid/gateway";

const SECRET = "access-sandbox-do-not-leak";

const config: PlaidConfig = {
  clientId: "client-id",
  secret: "server-secret",
  env: "sandbox",
  transactionsDaysRequested: 120,
  webhookUrl: "https://example.com/api/plaid/webhook",
  redirectUri: null,
};

describe("createPlaidGateway", () => {
  it("requests a transactions link token for the signed-in user and returns only the link token", async () => {
    let linkRequest: Record<string, unknown> | null = null;
    const client = {
      link: {
        createToken: async (request: Record<string, unknown>) => {
          linkRequest = request;
          return { link_token: "link-sandbox-123" };
        },
      },
      item: { exchangePublicToken: async () => ({ access_token: "", item_id: "" }), remove: async () => ({}) },
      accounts: { get: async () => ({ accounts: [], item: {} }) },
    };

    const gateway = createPlaidGateway({
      client: client as unknown as PlaidClient,
      config,
    });
    const linkToken = await gateway.createLinkToken("user-real");

    expect(linkToken).toBe("link-sandbox-123");
    expect(linkRequest).toMatchObject({
      client_name: "RosiePlan",
      language: "en",
      country_codes: ["US"],
      user: { client_user_id: "user-real" },
      products: ["transactions"],
      transactions: { days_requested: 120 },
      webhook: "https://example.com/api/plaid/webhook",
    });
    expect(linkRequest).not.toHaveProperty("secret");
    expect(JSON.stringify(linkRequest)).not.toContain("server-secret");
  });

  it("turns Plaid failures into a message that omits tokens and the raw client error", async () => {
    const failure = new Error(`network ${SECRET}`);
    failure.name = "PlaidError";
    Object.assign(failure, {
      statusCode: 400,
      body: {
        error_code: "INVALID_PUBLIC_TOKEN",
        error_message: "could not exchange",
        display_message: null,
        access_token: SECRET,
      },
      rawResponse: { headers: { "PLAID-SECRET": "server-secret" } },
    });
    const client = {
      link: { createToken: async () => ({ link_token: "link-sandbox-123" }) },
      item: {
        exchangePublicToken: async () => {
          throw failure;
        },
        remove: async () => ({}),
      },
      accounts: { get: async () => ({ accounts: [], item: {} }) },
    };

    const gateway = createPlaidGateway({
      client: client as unknown as PlaidClient,
      config,
    });

    await expect(gateway.exchangePublicToken("public-sandbox-abc")).rejects.toMatchObject({
      message: "INVALID_PUBLIC_TOKEN: could not exchange",
      status: 400,
    });
  });

  it("maps fetched accounts without returning the access token", async () => {
    const client = {
      link: { createToken: async () => ({ link_token: "link-sandbox-123" }) },
      item: {
        exchangePublicToken: async () => ({ access_token: SECRET, item_id: "item-1" }),
        remove: async () => ({}),
      },
      accounts: {
        get: async (request: { access_token: string }) => {
          expect(request.access_token).toBe(SECRET);
          return {
            accounts: [
              {
                account_id: "acc-1",
                name: "Plaid Checking",
                official_name: null,
                mask: "0000",
                type: "depository",
                subtype: "checking",
                balances: { iso_currency_code: "USD" },
              },
              {
                account_id: "acc-2",
                name: "Plaid Credit Card",
                official_name: null,
                mask: "3333",
                type: "credit",
                subtype: "credit card",
                balances: { iso_currency_code: "USD" },
              },
            ],
            item: {
              institution_id: "ins_109508",
              institution_name: "First Platypus Bank",
              consent_expiration_time: null,
            },
          };
        },
      },
    };

    const gateway = createPlaidGateway({
      client: client as unknown as PlaidClient,
      config,
    });
    const fetched = await gateway.fetchAccounts(SECRET);
    expect(fetched.institutionName).toBe("First Platypus Bank");
    expect(fetched.accounts.map((account) => account.accountKind)).toEqual([
      "checking",
      "credit_card",
    ]);
    expect(fetched).not.toHaveProperty("accessToken");
    expect(JSON.stringify(fetched)).not.toContain(SECRET);
  });

  it("syncs with the stored cursor and does not return the access token", async () => {
    let syncRequest: Record<string, unknown> | null = null;
    const client = {
      link: { createToken: async () => ({ link_token: "link-sandbox-123" }) },
      item: {
        exchangePublicToken: async () => ({ access_token: SECRET, item_id: "item-1" }),
        remove: async () => ({}),
      },
      accounts: { get: async () => ({ accounts: [], item: {} }) },
      transactions: {
        sync: async (request: Record<string, unknown>) => {
          syncRequest = request;
          return {
            added: [
              {
                transaction_id: "txn-1",
                account_id: "acc-1",
                amount: 6.33,
                iso_currency_code: "USD",
                date: "2026-03-02",
                name: "Starbucks",
                merchant_name: "Starbucks",
                pending: true,
                pending_transaction_id: null,
                personal_finance_category: { primary: "FOOD_AND_DRINK", detailed: "FOOD_AND_DRINK_COFFEE" },
              },
            ],
            modified: [],
            removed: [{ transaction_id: "old-1", account_id: "acc-1" }],
            next_cursor: "cursor-2",
            has_more: false,
            accounts: [
              {
                account_id: "acc-1",
                name: "Plaid Checking",
                type: "depository",
                subtype: "checking",
                balances: { iso_currency_code: "USD", current: 110.1, available: 100.2 },
              },
            ],
          };
        },
      },
    };

    const gateway = createPlaidGateway({
      client: client as unknown as PlaidClient,
      config,
    });
    const page = await gateway.syncTransactions(SECRET, "cursor-1");
    expect(syncRequest).toMatchObject({
      access_token: SECRET,
      cursor: "cursor-1",
      count: 100,
      options: { include_original_description: true },
    });
    expect(page.nextCursor).toBe("cursor-2");
    expect(page.added[0]?.merchantName).toBe("Starbucks");
    expect(page.added[0]?.pending).toBe(true);
    expect(page.removed).toEqual([{ transactionId: "old-1", accountId: "acc-1" }]);
    expect(page.accounts[0]?.currentBalance).toBe(110.1);
    expect(page).not.toHaveProperty("accessToken");
    expect(JSON.stringify(page)).not.toContain(SECRET);
  });
});
