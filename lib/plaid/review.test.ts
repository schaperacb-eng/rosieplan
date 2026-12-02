import { describe, expect, it } from "vitest";
import {
  bankImportBudgetAmounts,
  budgetItemTypeFor,
  decideMatchActual,
  findMerchantRule,
  isInboxTransaction,
  normalizeMerchantKey,
  shouldWriteBudgetItem,
} from "@/lib/plaid/review";

describe("bank review amounts", () => {
  it("adds the bank amount as an actual and does not add budget", () => {
    expect(bankImportBudgetAmounts(4.22, "expense")).toEqual({ budgetAmount: 0, actualAmount: 4.22 });
    expect(bankImportBudgetAmounts(-80, "income")).toEqual({ budgetAmount: 0, actualAmount: 80 });
    expect(bankImportBudgetAmounts(-12, "expense")).toEqual({ budgetAmount: 0, actualAmount: -12 });
  });

  it("uses the category type, and the transaction sign when the category is both", () => {
    expect(budgetItemTypeFor(12, "expense")).toBe("expense");
    expect(budgetItemTypeFor(-12, "income")).toBe("income");
    expect(budgetItemTypeFor(-12, "both")).toBe("income");
    expect(budgetItemTypeFor(12, "both")).toBe("expense");
  });

  it("does not create a budget row while the bank still says pending", () => {
    expect(shouldWriteBudgetItem("pending")).toBe(false);
    expect(shouldWriteBudgetItem("posted")).toBe(true);
    expect(shouldWriteBudgetItem("removed")).toBe(false);
  });
});

describe("decideMatchActual", () => {
  it("fills an empty manual actual and leaves a matching actual unchanged", () => {
    expect(decideMatchActual(null, 18.5, false)).toEqual({ ok: true, nextActual: 18.5 });
    expect(decideMatchActual(18.5, -18.5, false)).toEqual({ ok: true, nextActual: null });
  });

  it("refuses to add a bank amount on top of a different manual actual", () => {
    const refused = decideMatchActual(25, 18.5, false);
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.error).toMatch(/will not add/);
    }
    expect(decideMatchActual(25, 18.5, true)).toEqual({ ok: true, nextActual: 18.5 });
  });
});

describe("merchant rules", () => {
  const rules = [
    {
      id: "rule-1",
      merchantNormalized: "starbucks",
      assignmentKind: "expense" as const,
      categoryId: "cat-coffee",
      categoryName: "Coffee",
    },
  ];

  it("matches a merchant regardless of letter case", () => {
    expect(normalizeMerchantKey("  Starbucks   ")).toBe("starbucks");
    expect(findMerchantRule(rules, "STARBUCKS", "STARBUCKS STORE")?.categoryName).toBe("Coffee");
    expect(findMerchantRule(rules, null, "Uber")).toBeNull();
  });

  it("counts only unreviewed visible transactions in the inbox", () => {
    expect(
      isInboxTransaction({
        reviewStatus: "unreviewed",
        providerLifecycle: "posted",
        supersededById: null,
      }),
    ).toBe(true);
    expect(
      isInboxTransaction({
        reviewStatus: "committed",
        providerLifecycle: "posted",
        supersededById: null,
      }),
    ).toBe(false);
    expect(
      isInboxTransaction({
        reviewStatus: "unreviewed",
        providerLifecycle: "removed",
        supersededById: null,
      }),
    ).toBe(false);
  });
});
