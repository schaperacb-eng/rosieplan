import { describe, expect, it } from "vitest";
import { dedupePlaidAccounts, mapAccountKind, mapPlaidAccount } from "@/lib/plaid/map-account";

describe("mapAccountKind", () => {
  it.each([
    ["depository", "checking", "checking"],
    ["depository", "cash management", "checking"],
    ["depository", "savings", "savings"],
    ["depository", "money market", "savings"],
    ["depository", "cd", "savings"],
    ["credit", "credit card", "credit_card"],
    ["credit", null, "credit_card"],
    ["depository", "hsa", "other"],
    ["depository", "paypal", "other"],
    ["loan", "student", "other"],
    ["investment", "brokerage", "other"],
    [null, null, "other"],
  ] as const)("maps type %s subtype %s to %s", (type, subtype, expected) => {
    expect(mapAccountKind(type, subtype)).toBe(expected);
  });
});

describe("mapPlaidAccount", () => {
  it("maps a checking account and defaults missing currency to USD", () => {
    expect(
      mapPlaidAccount({
        account_id: "acc-checking",
        name: "Plaid Checking",
        official_name: "Plaid Gold Standard 0% Interest Checking",
        mask: "0000",
        type: "depository",
        subtype: "checking",
        balances: { iso_currency_code: null },
      }),
    ).toEqual({
      plaidAccountId: "acc-checking",
      name: "Plaid Checking",
      officialName: "Plaid Gold Standard 0% Interest Checking",
      mask: "0000",
      subtype: "checking",
      accountKind: "checking",
      isoCurrencyCode: "USD",
      currentBalance: null,
      availableBalance: null,
      balanceLimit: null,
    });
  });

  it("skips accounts without an id and dedupes by account id", () => {
    const accounts = dedupePlaidAccounts([
      { account_id: " ", name: "Blank" },
      { account_id: "acc-1", name: "First", type: "depository", subtype: "checking" },
      {
        account_id: "acc-1",
        name: "Second",
        type: "depository",
        subtype: "savings",
        balances: { iso_currency_code: "eur" },
      },
    ]);

    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.name).toBe("Second");
    expect(accounts[0]?.accountKind).toBe("savings");
    expect(accounts[0]?.isoCurrencyCode).toBe("EUR");
  });

  it("falls back to a display name", () => {
    expect(mapPlaidAccount({ account_id: "acc-2", name: "  " })?.name).toBe("Account");
  });
});
