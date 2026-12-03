import { describe, expect, it } from "vitest";
import { applySyncPage, isVisibleTransaction } from "@/lib/plaid/apply-sync";
import { normalizePlaidAmount } from "@/lib/plaid/normalize-transaction";
import type { SyncTransaction } from "@/lib/plaid/sync-page";
import { runTransactionSync } from "@/lib/plaid/sync-loop";
import { PlaidConnectError } from "@/lib/plaid/errors";

const checking = { id: "acct-checking", plaidAccountId: "plaid-checking", accountKind: "checking" as const };
const card = { id: "acct-card", plaidAccountId: "plaid-card", accountKind: "credit_card" as const };

function txn(overrides: Partial<SyncTransaction> = {}): SyncTransaction {
  return {
    transactionId: "txn-spend",
    accountId: "plaid-checking",
    amount: 4.22,
    isoCurrencyCode: "USD",
    date: "2026-03-01",
    authorizedDate: "2026-02-28",
    name: "Starbucks",
    merchantName: "Starbucks",
    pending: false,
    pendingTransactionId: null,
    categoryPrimary: "FOOD_AND_DRINK",
    categoryDetailed: "FOOD_AND_DRINK_COFFEE",
    datetime: "2026-03-01T15:00:00Z",
    ...overrides,
  };
}

describe("normalizePlaidAmount", () => {
  it("keeps Plaid's sign for spending, income, and card purchases", () => {
    expect(normalizePlaidAmount(4.225, "checking")).toBe(4.23);
    expect(normalizePlaidAmount(-2500, "checking")).toBe(-2500);
    expect(normalizePlaidAmount(19.9, "credit_card")).toBe(19.9);
    expect(normalizePlaidAmount(-19.9, "credit_card")).toBe(-19.9);
  });
});

describe("applySyncPage", () => {
  it("adds transactions, updates them in place, and hides removed ones", () => {
    const first = applySyncPage({
      accounts: [checking, card],
      existing: [],
      added: [
        txn(),
        txn({
          transactionId: "txn-payroll",
          amount: -2500,
          name: "Payroll",
          merchantName: null,
          categoryPrimary: "INCOME",
          categoryDetailed: "INCOME_WAGES",
        }),
        txn({
          transactionId: "txn-card",
          accountId: "plaid-card",
          amount: 42.5,
          name: "United Airlines",
          merchantName: "United Airlines",
          categoryPrimary: "TRAVEL",
          categoryDetailed: "TRAVEL_FLIGHTS",
        }),
      ],
      modified: [],
      removed: [],
    });

    expect(first.counts).toEqual({ added: 3, modified: 0, removed: 0 });
    expect(first.transactions.filter(isVisibleTransaction)).toHaveLength(3);
    expect(first.transactions.find((row) => row.externalTransactionId === "txn-payroll")?.amount).toBe(-2500);

    const second = applySyncPage({
      accounts: [checking, card],
      existing: first.transactions,
      added: [txn()],
      modified: [txn({ amount: 5 })],
      removed: [{ transactionId: "txn-card", accountId: "plaid-card" }],
    });

    const spend = second.transactions.find((row) => row.externalTransactionId === "txn-spend");
    const removed = second.transactions.find((row) => row.externalTransactionId === "txn-card");
    expect(second.transactions.filter((row) => row.externalTransactionId === "txn-spend")).toHaveLength(1);
    expect(spend?.amount).toBe(5);
    expect(removed?.providerLifecycle).toBe("removed");
    expect(removed?.removalReason).toBe("provider_removed");
    expect(second.transactions.filter(isVisibleTransaction).map((row) => row.externalTransactionId).sort()).toEqual([
      "txn-payroll",
      "txn-spend",
    ]);
  });

  it("replaces a pending transaction with the posted one", () => {
    let sequence = 0;
    const nextId = () => `txn-${++sequence}`;
    const pending = applySyncPage({
      nextId,
      accounts: [checking],
      existing: [],
      added: [
        txn({
          transactionId: "pending-1",
          amount: 12,
          pending: true,
          name: "Uber",
          merchantName: "Uber",
        }),
      ],
      modified: [],
      removed: [],
    });

    const posted = applySyncPage({
      nextId,
      accounts: [checking],
      existing: pending.transactions,
      added: [
        txn({
          transactionId: "posted-1",
          amount: 12.5,
          pending: false,
          pendingTransactionId: "pending-1",
          name: "Uber",
          merchantName: "Uber",
        }),
      ],
      modified: [],
      removed: [],
    });

    const pendingRow = posted.transactions.find((row) => row.externalTransactionId === "pending-1");
    const postedRow = posted.transactions.find((row) => row.externalTransactionId === "posted-1");
    expect(pendingRow?.providerLifecycle).toBe("removed");
    expect(pendingRow?.removalReason).toBe("superseded_by_posted");
    expect(pendingRow?.supersededById).toBe(postedRow?.id);
    expect(postedRow?.supersedesId).toBe(pendingRow?.id);
    expect(posted.transactions.filter(isVisibleTransaction)).toEqual([postedRow]);
  });

  it("carries a category chosen while pending onto the posted transaction", () => {
    let sequence = 0;
    const nextId = () => `carry-${++sequence}`;
    const pending = applySyncPage({
      nextId,
      accounts: [checking],
      existing: [],
      added: [txn({ transactionId: "pending-9", pending: true, amount: 9 })],
      modified: [],
      removed: [],
    });
    const pendingRow = pending.transactions[0];
    if (!pendingRow) {
      throw new Error("missing pending row");
    }
    pendingRow.reviewStatus = "categorized";
    pendingRow.categoryId = "cat-food";

    const posted = applySyncPage({
      nextId,
      accounts: [checking],
      existing: [pendingRow],
      added: [
        txn({
          transactionId: "posted-9",
          pending: false,
          pendingTransactionId: "pending-9",
          amount: 9,
        }),
      ],
      modified: [],
      removed: [],
    });
    const postedRow = posted.transactions.find((row) => row.externalTransactionId === "posted-9");
    expect(postedRow?.reviewStatus).toBe("categorized");
    expect(postedRow?.categoryId).toBe("cat-food");
    expect(postedRow?.ledgerDisposition).toBe("none");
    expect(postedRow?.needsReview).toBe(false);
  });

  it("keeps the pending category when the posted amount is different", () => {
    let sequence = 0;
    const nextId = () => `amount-${++sequence}`;
    const pending = applySyncPage({
      nextId,
      accounts: [checking],
      existing: [],
      added: [txn({ transactionId: "pending-amt", pending: true, amount: 9 })],
      modified: [],
      removed: [],
    });
    const pendingRow = pending.transactions[0];
    if (!pendingRow) {
      throw new Error("missing pending row");
    }
    pendingRow.reviewStatus = "committed";
    pendingRow.categoryId = "cat-food";
    pendingRow.ledgerDisposition = "none";

    const posted = applySyncPage({
      nextId,
      accounts: [checking],
      existing: [pendingRow],
      added: [
        txn({
          transactionId: "posted-amt",
          pending: false,
          pendingTransactionId: "pending-amt",
          amount: 11,
        }),
      ],
      modified: [],
      removed: [],
    });
    const postedRow = posted.transactions.find((row) => row.externalTransactionId === "posted-amt");
    expect(postedRow?.amount).toBe(11);
    expect(postedRow?.reviewStatus).toBe("committed");
    expect(postedRow?.categoryId).toBe("cat-food");
    expect(postedRow?.needsReview).toBe(false);
    expect(postedRow?.supersedesId).toBe(pendingRow.id);
  });

  it("flags a reviewed transaction when the amount changes", () => {
    const first = applySyncPage({
      accounts: [checking],
      existing: [],
      added: [txn({ amount: 10 })],
      modified: [],
      removed: [],
    });
    const existing = first.transactions[0];
    if (!existing) {
      throw new Error("missing transaction");
    }
    existing.ledgerDisposition = "committed_single";
    existing.reviewStatus = "committed";

    const updated = applySyncPage({
      accounts: [checking],
      existing: [existing],
      added: [],
      modified: [txn({ amount: 11 })],
      removed: [],
    });

    expect(updated.transactions[0]?.amount).toBe(11);
    expect(updated.transactions[0]?.needsReview).toBe(true);
    expect(updated.transactions[0]?.reviewStatus).toBe("committed");
    expect(updated.transactions[0]?.ledgerDisposition).toBe("committed_single");
  });
});

describe("runTransactionSync", () => {
  it("walks every page and saves the cursor after each one", async () => {
    const savedCursors: string[] = [];
    const result = await runTransactionSync({
      initialCursor: null,
      accounts: [checking],
      fetchPage: async (cursor) => {
        if (!cursor) {
          return {
            added: [txn()],
            modified: [],
            removed: [],
            nextCursor: "cursor-1",
            hasMore: true,
            accounts: [],
          };
        }
        return {
          added: [txn({ transactionId: "txn-2", amount: -20, name: "Deposit", merchantName: null })],
          modified: [],
          removed: [],
          nextCursor: "cursor-2",
          hasMore: false,
          accounts: [],
        };
      },
      loadExisting: async () => [],
      savePage: async (page) => {
        savedCursors.push(page.cursor);
      },
    });

    expect(savedCursors).toEqual(["cursor-1", "cursor-2"]);
    expect(result).toMatchObject({ added: 2, modified: 0, removed: 0, cursor: "cursor-2" });
  });

  it("restarts from the saved cursor when Plaid mutates during pagination", async () => {
    let calls = 0;
    const result = await runTransactionSync({
      initialCursor: "cursor-saved",
      accounts: [checking],
      fetchPage: async (cursor) => {
        calls += 1;
        if (calls === 1) {
          throw new PlaidConnectError(
            "pagination changed",
            400,
            "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION",
          );
        }
        expect(cursor).toBe("cursor-saved");
        return {
          added: [txn()],
          modified: [],
          removed: [],
          nextCursor: "cursor-next",
          hasMore: false,
          accounts: [],
        };
      },
      loadExisting: async () => [],
      savePage: async () => undefined,
    });

    expect(calls).toBe(2);
    expect(result.added).toBe(1);
    expect(result.cursor).toBe("cursor-next");
  });
});
