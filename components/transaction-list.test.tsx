/**
 * @vitest-environment jsdom
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import TransactionList from "@/components/transaction-list";

describe("TransactionList", () => {
  it("shows date, merchant, amount, account, pending, and Plaid category", () => {
    render(
      <TransactionList
        transactions={[
          {
            id: "txn-1",
            date: "2026-03-01",
            merchantName: "Starbucks",
            description: "STARBUCKS STORE",
            amount: 4.22,
            currencyCode: "USD",
            accountName: "Plaid Checking",
            pending: true,
            category: { primary: "FOOD_AND_DRINK", detailed: "FOOD_AND_DRINK_COFFEE" },
          },
          {
            id: "txn-2",
            date: "2026-03-02",
            merchantName: null,
            description: "Payroll",
            amount: -2500,
            currencyCode: "USD",
            accountName: "Plaid Checking",
            pending: false,
            category: { primary: "INCOME", detailed: null },
          },
        ]}
      />,
    );

    expect(screen.getByText("Starbucks")).toBeVisible();
    expect(screen.getByText("Mar 1, 2026 · Plaid Checking")).toBeVisible();
    expect(screen.getByText("Food And Drink Coffee")).toBeVisible();
    expect(screen.getByText("Pending")).toBeVisible();
    expect(screen.getByText("$4.22")).toHaveClass("text-sage-700");
    expect(screen.getByText("Payroll")).toBeVisible();
    expect(screen.getByText("-$2,500.00")).toHaveClass("text-rosie-600");
  });
});
