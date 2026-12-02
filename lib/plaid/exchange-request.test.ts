import { describe, expect, it } from "vitest";
import { parseExchangePublicTokenRequest } from "@/lib/plaid/exchange-request";

const SECRET = "access-sandbox-from-client";

describe("parseExchangePublicTokenRequest", () => {
  it("keeps the public token and institution metadata and drops client ownership fields", () => {
    const parsed = parseExchangePublicTokenRequest({
      public_token: "  public-sandbox-abc  ",
      user_id: "user-attacker",
      access_token: SECRET,
      institution: {
        name: "First Platypus Bank",
        institution_id: "ins_109508",
      },
    });

    expect(parsed).toEqual({
      publicToken: "public-sandbox-abc",
      institution: {
        name: "First Platypus Bank",
        institutionId: "ins_109508",
      },
    });
    expect(parsed).not.toHaveProperty("user_id");
    expect(parsed).not.toHaveProperty("access_token");
    expect(JSON.stringify(parsed)).not.toContain(SECRET);
    expect(JSON.stringify(parsed)).not.toContain("user-attacker");
  });

  it("rejects a missing public token", () => {
    expect(parseExchangePublicTokenRequest({})).toEqual({
      error: "A Plaid public token is required.",
    });
    expect(parseExchangePublicTokenRequest(null)).toEqual({
      error: "Request body must be a JSON object.",
    });
  });
});
