/**
 * @vitest-environment jsdom
 */
import { applySpendingPlanReservations } from "@/lib/budget/spending-plan-ledger-reservations";
import { formatCurrency } from "@/lib/budget/utils";
import BudgetDashboard from "@/components/budget-dashboard";
import { SpendingPlanProvider } from "@/lib/spending-plan/spending-plan-context";
import {
  buildJenniferView,
  TEST_TODAY,
} from "@/lib/spending-plan/test-fixtures";
import type { Budget } from "@/lib/types/budget";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/dashboard",
}));

vi.mock("@/app/dashboard/actions", () => ({
  addBudgetItem: vi.fn(),
  copyBudgetToNextMonth: vi.fn(),
  createBudget: vi.fn(),
  deleteBudgetItem: vi.fn(),
  toggleBudgetItemCleared: vi.fn(),
  updateBeginningBalance: vi.fn(),
  updateBudgetItem: vi.fn(),
}));

vi.mock("@/lib/spending-plan/budget-ledger", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/spending-plan/budget-ledger")>();
  return {
    ...actual,
    getTodayIsoDate: () => TEST_TODAY,
  };
});

const budget: Budget = {
  id: "budget-aug",
  user_id: "11111111-1111-1111-1111-111111111111",
  month: "2026-08",
  beginning_balance: 300,
  created_at: "2026-08-01T00:00:00Z",
};

const jenniferPlanWithFlexibleSpend = buildJenniferView([
  {
    id: "e1",
    user_id: "11111111-1111-1111-1111-111111111111",
    name: "Purchase",
    category: "Everything Else",
    type: "expense",
    actual_amount: 100,
    transaction_date: "2026-08-05",
  },
  {
    id: "e2",
    user_id: "11111111-1111-1111-1111-111111111111",
    name: "Purchase",
    category: "Dining Out",
    type: "expense",
    actual_amount: 40,
    transaction_date: "2026-08-05",
  },
  {
    id: "e3",
    user_id: "11111111-1111-1111-1111-111111111111",
    name: "Purchase",
    category: "Shopping",
    type: "expense",
    actual_amount: 38,
    transaction_date: "2026-08-05",
  },
]);

function renderBudget(plans = [jenniferPlanWithFlexibleSpend]) {
  return render(
    <SpendingPlanProvider
      initialPlans={plans}
      initialSelectedPlanId={plans[0]?.id ?? null}
    >
      <BudgetDashboard
        monthKey="2026-08"
        budget={budget}
        items={[]}
        categories={[]}
        savingsAccounts={[]}
        activeLoans={[]}
        userEmail="test@example.com"
      />
    </SpendingPlanProvider>,
  );
}

afterEach(() => {
  cleanup();
});

describe("BudgetDashboard cross-feature panels", () => {
  it("does not render the Activity review alert strip", () => {
    renderBudget();
    expect(screen.queryByRole("link", { name: "Review activity" })).not.toBeInTheDocument();
    expect(screen.queryByText(/need review/i)).not.toBeInTheDocument();
  });

  it("does not render Today's Pace or Open Spending Plan strip", () => {
    renderBudget();
    expect(screen.queryByText(/Today's Pace/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open Spending Plan" })).not.toBeInTheDocument();
  });

  it("does not render the Forecast Spending Plan reservations detail panel", () => {
    renderBudget();
    expect(
      screen.queryByText(/Forecast — Spending Plan reservations/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/applied to BRB/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Same-cycle allowance overlap/i)).not.toBeInTheDocument();
  });

  it("still reflects Spending Plan flexible reserve in Forecast Ending Balance", () => {
    const { summary: ledgerSummary } = applySpendingPlanReservations(
      budget.beginning_balance,
      [],
      jenniferPlanWithFlexibleSpend,
      TEST_TODAY,
      [jenniferPlanWithFlexibleSpend],
    );
    expect(ledgerSummary.projectedEndingBalance).toBe(153);

    renderBudget();
    const summaryGrid = screen.getByText("Budgeted Income").closest("section");
    expect(summaryGrid).not.toBeNull();
    const summaryCards = within(summaryGrid as HTMLElement);
    expect(summaryCards.getByText("Forecast Ending Balance")).toBeInTheDocument();
    expect(summaryCards.getByText(formatCurrency(153))).toBeInTheDocument();
  });

  it("places Copy to Next Month in the page header actions", () => {
    renderBudget();
    const copyButtons = screen.getAllByRole("button", { name: "Copy to Next Month" });
    expect(copyButtons).toHaveLength(1);
    const header = copyButtons[0]!.closest(".flex.flex-col.gap-4");
    expect(header).not.toBeNull();
    expect(within(header as HTMLElement).getByText("Monthly ledger")).toBeInTheDocument();
  });
});
