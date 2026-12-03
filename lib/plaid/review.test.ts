import { describe, expect, it } from "vitest";
import {
  bankImportBudgetAmounts,
  budgetItemTypeFor,
  chargeContribution,
  decideMatchActual,
  findMerchantRule,
  isInboxTransaction,
  normalizeMerchantKey,
  overlayLinkedSpend,
  planPendingBudgetFollowUp,
  shouldWriteBudgetItem,
  sumLinkedSpend,
  type BankImportSnapshot,
  type LinkedBudgetItem,
  type PostedSuccessor,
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

  it("creates a budget row for pending and posted charges, not removed ones", () => {
    expect(shouldWriteBudgetItem("pending")).toBe(true);
    expect(shouldWriteBudgetItem("posted")).toBe(true);
    expect(shouldWriteBudgetItem("removed")).toBe(false);
  });
});

describe("planPendingBudgetFollowUp", () => {
  const pendingImport: BankImportSnapshot = {
    id: "pending-row",
    providerLifecycle: "removed",
    removalReason: "superseded_by_posted",
    amount: 10,
    transactionDate: "2026-03-02",
    categoryId: "cat-food",
  };
  const item: LinkedBudgetItem = {
    id: "budget-1",
    importedTransactionId: "pending-row",
    type: "expense",
    actualAmount: 10,
    transactionDate: "2026-03-02",
    month: "2026-03-01",
  };

  it("moves the same budget row onto the posted transaction and updates a changed amount", () => {
    const successor: PostedSuccessor = {
      id: "posted-row",
      supersedesId: "pending-row",
      amount: 12.5,
      transactionDate: "2026-03-03",
      categoryId: "cat-food",
    };
    const plan = planPendingBudgetFollowUp(
      [item],
      new Map([[pendingImport.id, pendingImport]]),
      new Map([[pendingImport.id, successor]]),
    );
    expect(plan.drops).toEqual([]);
    expect(plan.moves).toEqual([
      {
        budgetItemId: "budget-1",
        fromImportId: "pending-row",
        toImportId: "posted-row",
        actualAmount: 12.5,
        transactionDate: "2026-03-03",
        month: "2026-03-01",
        categoryId: "cat-food",
      },
    ]);
    expect(plan.markCommitted).toEqual([{ importId: "posted-row", categoryId: "cat-food" }]);
  });

  it("does not create a second budget row when the posted transaction already has one", () => {
    const successor: PostedSuccessor = {
      id: "posted-row",
      supersedesId: "pending-row",
      amount: 12.5,
      transactionDate: "2026-03-03",
      categoryId: "cat-food",
    };
    const postedItem: LinkedBudgetItem = {
      ...item,
      id: "budget-2",
      importedTransactionId: "posted-row",
      actualAmount: 12.5,
      transactionDate: "2026-03-03",
    };
    const plan = planPendingBudgetFollowUp(
      [item, postedItem],
      new Map([
        [pendingImport.id, pendingImport],
        [
          "posted-row",
          {
            id: "posted-row",
            providerLifecycle: "posted",
            removalReason: null,
            amount: 12.5,
            transactionDate: "2026-03-03",
            categoryId: "cat-food",
          },
        ],
      ]),
      new Map([[pendingImport.id, successor]]),
    );
    expect(plan.moves).toEqual([]);
    expect(plan.drops).toEqual(["budget-1"]);
  });

  it("removes the budget row when a pending charge never posts", () => {
    const removed: BankImportSnapshot = {
      ...pendingImport,
      providerLifecycle: "removed",
      removalReason: "provider_removed",
    };
    const plan = planPendingBudgetFollowUp([item], new Map([[removed.id, removed]]), new Map());
    expect(plan.drops).toEqual(["budget-1"]);
    expect(plan.moves).toEqual([]);
  });

  it("updates the actual while the charge is still pending", () => {
    const stillPending: BankImportSnapshot = {
      ...pendingImport,
      providerLifecycle: "pending",
      removalReason: null,
      amount: 15,
    };
    const plan = planPendingBudgetFollowUp([item], new Map([[stillPending.id, stillPending]]), new Map());
    expect(plan.moves).toEqual([]);
    expect(plan.drops).toEqual([]);
    expect(plan.refreshes).toEqual([
      {
        budgetItemId: "budget-1",
        actualAmount: 15,
        transactionDate: "2026-03-02",
        month: "2026-03-01",
      },
    ]);
  });
});

describe("linked charges on a planned line", () => {
  const allowance = {
    id: "allowance",
    actual_amount: null as number | null,
    type: "expense",
    source: "manual",
  };

  it("adds several charges onto the line and keeps a hand-typed actual", () => {
    const totals = sumLinkedSpend(
      [allowance],
      [
        { budgetItemId: "allowance", importId: "charge-1" },
        { budgetItemId: "allowance", importId: "charge-2" },
      ],
      [
        { id: "charge-1", amount: 75, providerLifecycle: "posted", supersededById: null },
        { id: "charge-2", amount: 20, providerLifecycle: "pending", supersededById: null },
      ],
    );
    expect(totals.allowance).toBe(95);
    const overlaid = overlayLinkedSpend(allowance, totals.allowance);
    expect(overlaid.actual_amount).toBe(95);
    expect(overlaid.paid).toBe(true);
    expect(overlaid.linkedBankCleared).toBe(true);
    expect(allowance.actual_amount).toBeNull();

    const withTyped = { ...allowance, actual_amount: 40 };
    expect(overlayLinkedSpend(withTyped, 75).actual_amount).toBe(115);
    expect(withTyped.actual_amount).toBe(40);
  });

  it("follows a changed amount and drops a removed pending charge", () => {
    expect(chargeContribution(80, "expense")).toBe(80);
    const totals = sumLinkedSpend(
      [allowance, { id: "bank-row", type: "expense", source: "bank_import" }],
      [
        { budgetItemId: "allowance", importId: "kept" },
        { budgetItemId: "allowance", importId: "gone" },
        { budgetItemId: "bank-row", importId: "own" },
      ],
      [
        { id: "kept", amount: 80, providerLifecycle: "posted", supersededById: null },
        { id: "gone", amount: 75, providerLifecycle: "removed", supersededById: null },
        { id: "own", amount: 10, providerLifecycle: "posted", supersededById: null },
      ],
    );
    expect(totals).toEqual({ allowance: 80 });
    expect(overlayLinkedSpend({ actual_amount: null }, undefined).actual_amount).toBeNull();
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
