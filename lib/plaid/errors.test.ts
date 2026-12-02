import { afterEach, describe, expect, it } from "vitest";
import { PlaidError } from "plaid";
import {
  containsPlaidCredential,
  PlaidConfigError,
  PlaidConnectError,
  redactSecrets,
  safeDbMessage,
  toSafePlaidFailure,
} from "@/lib/plaid/errors";
import { plaidJson } from "@/lib/plaid/http";
import { assertNoSecretFields, SecretLeakError } from "@/lib/plaid/secrets";

const SECRET = "access-sandbox-do-not-leak";

describe("Plaid error sanitizing", () => {
  it("reads Plaid error codes without the SDK error message or raw response", () => {
    const error = new PlaidError({
      message: `request failed ${SECRET}`,
      statusCode: 400,
      body: {
        error_code: "INVALID_PUBLIC_TOKEN",
        error_message: "public token expired",
        display_message: null,
        access_token: SECRET,
      },
      rawResponse: {
        headers: new Headers({ "PLAID-SECRET": "super-secret-value" }),
      } as never,
    });

    const failure = toSafePlaidFailure(error);
    expect(failure).toEqual({
      message: "INVALID_PUBLIC_TOKEN: public token expired",
      status: 400,
    });
    expect(failure.message).not.toContain(SECRET);
    expect(failure.message).not.toContain("super-secret-value");
  });

  it("replaces credential failures with a fixed message", () => {
    const error = new PlaidError({
      message: "unauthorized",
      statusCode: 401,
      body: {
        error_code: "INVALID_API_KEYS",
        error_message: `secret ${SECRET}`,
        display_message: null,
      },
    });

    const failure = toSafePlaidFailure(error);
    expect(failure.status).toBe(500);
    expect(failure.message).toContain("PLAID_CLIENT_ID");
    expect(failure.message).not.toContain(SECRET);
  });

  it("does not pass through generic Error messages", () => {
    const failure = toSafePlaidFailure(new Error(`boom ${SECRET}`));
    expect(failure.message).toBe("The bank connection could not be completed.");
    expect(failure.message).not.toContain(SECRET);
  });

  it("keeps our own config and connect errors", () => {
    expect(toSafePlaidFailure(new PlaidConfigError("PLAID_ENV must be sandbox or production."))).toEqual({
      message: "PLAID_ENV must be sandbox or production.",
      status: 500,
    });
    expect(toSafePlaidFailure(new PlaidConnectError("This bank is already connected.", 409))).toEqual({
      message: "This bank is already connected.",
      status: 409,
    });
  });

  it("redacts credential-shaped strings and database messages that include them", () => {
    expect(redactSecrets(`token ${SECRET} done`)).toBe("token [redacted] done");
    expect(containsPlaidCredential("public-production-abc")).toBe(true);
    expect(
      safeDbMessage(`duplicate ${SECRET}`, "The bank connection could not be saved."),
    ).toBe("The bank connection could not be saved.");
    expect(
      safeDbMessage(
        "Could not find the function public.store_plaid_access_token in the schema cache",
        "fallback",
      ),
    ).toMatch(/Vault helpers/);
  });
});

describe("response secret guard", () => {
  it("rejects secret field names and credential values", () => {
    expect(() => assertNoSecretFields({ access_token: "nope" })).toThrow(SecretLeakError);
    expect(() => assertNoSecretFields({ nested: { value: SECRET } })).toThrow(SecretLeakError);
    expect(() =>
      assertNoSecretFields({ link_token: "link-sandbox-ok", item: { id: "1" } }),
    ).not.toThrow();
  });

  it("replaces a poisoned JSON body before it can be sent", async () => {
    const response = plaidJson({ link_token: SECRET });
    const body = await response.json();
    expect(response.status).toBe(500);
    expect(JSON.stringify(body)).not.toContain(SECRET);
    expect(body).toEqual({ error: "The bank connection could not be completed." });
  });
});

describe("plaid config", () => {
  const keys = [
    "PLAID_CLIENT_ID",
    "PLAID_SECRET",
    "PLAID_ENV",
    "PLAID_TRANSACTIONS_DAYS_REQUESTED",
    "PLAID_WEBHOOK_URL",
    "PLAID_REDIRECT_URI",
  ];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

  afterEach(() => {
    for (const key of keys) {
      if (saved[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    }
  });

  it("defaults the environment to sandbox and reads optional link settings", async () => {
    process.env.PLAID_CLIENT_ID = "id";
    process.env.PLAID_SECRET = "secret-value";
    delete process.env.PLAID_ENV;
    process.env.PLAID_TRANSACTIONS_DAYS_REQUESTED = "180";
    process.env.PLAID_WEBHOOK_URL = "https://example.com/api/plaid/webhook";
    process.env.PLAID_REDIRECT_URI = "http://localhost:3000/dashboard/accounts";

    const { getPlaidConfig } = await import("@/lib/plaid/config");
    const config = getPlaidConfig();
    expect(config.env).toBe("sandbox");
    expect(config.transactionsDaysRequested).toBe(180);
    expect(config.webhookUrl).toBe("https://example.com/api/plaid/webhook");
    expect(config.redirectUri).toBe("http://localhost:3000/dashboard/accounts");
    expect(config.secret).toBe("secret-value");
  });

  it("rejects a missing secret without echoing values", async () => {
    delete process.env.PLAID_CLIENT_ID;
    process.env.PLAID_SECRET = SECRET;
    const { getPlaidConfig } = await import("@/lib/plaid/config");
    expect(() => getPlaidConfig()).toThrow(/PLAID_CLIENT_ID or PLAID_SECRET/);
    try {
      getPlaidConfig();
    } catch (error) {
      expect(error).toBeInstanceOf(PlaidConfigError);
      expect((error as Error).message).not.toContain(SECRET);
    }
  });

  it("rejects unknown environments", async () => {
    process.env.PLAID_CLIENT_ID = "id";
    process.env.PLAID_SECRET = "secret-value";
    process.env.PLAID_ENV = "development";
    const { getPlaidConfig } = await import("@/lib/plaid/config");
    expect(() => getPlaidConfig()).toThrow(/sandbox or production/);
  });
});
