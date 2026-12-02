import { initialMockInboxTransactions } from "@/lib/transactions-inbox/mock-data";
import {
  amountsMatchTransactionTotal,
  countNeedsReview,
} from "@/lib/transactions-inbox/utils";
import type { MockSplitLine } from "@/lib/types/transaction-inbox-ui";
import { describe, expect, it } from "vitest";

describe("transactions inbox utils", () => {
  it("counts transactions needing review in mock seed data", () => {
    expect(countNeedsReview(initialMockInboxTransactions)).toBe(6);
  });

  it("validates balanced split totals", () => {
    const lines: MockSplitLine[] = [
      { id: "1", category: "Groceries", amount: "82.15" },
      { id: "2", category: "Household", amount: "28.42" },
      { id: "3", category: "Pet Supplies", amount: "19.99" },
      { id: "4", category: "Clothing", amount: "12.11" },
    ];

    expect(amountsMatchTransactionTotal(142.67, lines)).toBe(true);
  });

  it("rejects split totals that do not match the transaction", () => {
    const lines: MockSplitLine[] = [
      { id: "1", category: "Groceries", amount: "50" },
      { id: "2", category: "Household", amount: "50" },
    ];

    expect(amountsMatchTransactionTotal(142.67, lines)).toBe(false);
  });
});
