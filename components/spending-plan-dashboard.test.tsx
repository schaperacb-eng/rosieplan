/**
 * @vitest-environment jsdom
 */
import DashboardInboxProvider from "@/components/dashboard-inbox-provider";
import DashboardNav from "@/components/dashboard-nav";
import SpendingPlanDashboard from "@/components/spending-plan-dashboard";
import {
  buildJenniferView,
  expenseItem,
  TEST_TODAY,
} from "@/lib/spending-plan/test-fixtures";
import { computeSpendingPlanMetrics, roundPace } from "@/lib/spending-plan/utils";
import { render, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/app/dashboard/spending-plan/actions", () => ({
  upsertSpendingPlanAction: vi.fn(),
}));

vi.mock("@/lib/spending-plan/budget-ledger", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/spending-plan/budget-ledger")>();
  return {
    ...actual,
    getTodayIsoDate: () => TEST_TODAY,
  };
});

function renderWithProviders(ui: ReactNode, plans = [buildJenniferView([])]) {
  return render(
    <DashboardInboxProvider initialPlans={plans} initialSelectedPlanId={plans[0]?.id ?? null}>
      {ui}
    </DashboardInboxProvider>,
  );
}

const jenniferWithSpend = buildJenniferView([
  expenseItem({ id: "e1", category: "Everything Else", actual_amount: 115 }),
  expenseItem({ id: "e2", category: "Dining Out", actual_amount: 36.15 }),
  expenseItem({ id: "e3", category: "Shopping", actual_amount: 42.5 }),
  expenseItem({ id: "e4", category: "Gas", actual_amount: 43.2 }),
]);

const jenniferPace = roundPace(
  computeSpendingPlanMetrics(jenniferWithSpend, TEST_TODAY).currentDailyPace,
);

describe("SpendingPlanDashboard flexible and tracked UI", () => {
  it("shows Gas under Tracked Categories and not Groceries", () => {
    const { container } = renderWithProviders(<SpendingPlanDashboard />, [jenniferWithSpend]);
    const view = within(container);

    expect(view.getByText("Tracked Categories")).toBeInTheDocument();
    expect(view.getByText("Flexible Spending")).toBeInTheDocument();
    expect(view.getAllByText("Gas").length).toBeGreaterThan(0);
    expect(view.queryByText("Groceries")).not.toBeInTheDocument();
  });

  it("shows Jennifer flexible summary and pace from Budget-derived flexible categories", () => {
    const { container } = renderWithProviders(<SpendingPlanDashboard />, [jenniferWithSpend]);
    const view = within(container);

    expect(view.getByText("Today's Pace", { exact: true })).toBeInTheDocument();
    expect(view.getByText(formatPace(jenniferPace))).toBeInTheDocument();
    expect(view.getByText("$131.35")).toBeInTheDocument();
    expect(view.getByText("$193.65")).toBeInTheDocument();
    expect(view.getByRole("heading", { name: "Budget activity this cycle" })).toBeInTheDocument();
  });

  it("shows empty state when no actual spending exists in the cycle", () => {
    const { container } = renderWithProviders(<SpendingPlanDashboard />, [buildJenniferView([])]);
    const view = within(container);

    expect(view.getByText(/No actual expenses in this cycle yet/i)).toBeInTheDocument();
  });

  it("does not show the mock Add Test Spending control", () => {
    const { container } = renderWithProviders(<SpendingPlanDashboard />, [jenniferWithSpend]);
    const view = within(container);

    expect(view.queryByRole("button", { name: "Add Test Spending" })).not.toBeInTheDocument();
  });

  it("shows archived messaging for archived plans", () => {
    const archived = {
      ...jenniferWithSpend,
      status: "archived" as const,
    };
    const { container } = renderWithProviders(<SpendingPlanDashboard />, [archived]);
    const view = within(container);

    expect(view.getByText("This plan is archived")).toBeInTheDocument();
  });
});

describe("Activity navigation badge", () => {
  it("shows Activity in navigation with inbox badge", () => {
    const { container } = renderWithProviders(<DashboardNav />, [jenniferWithSpend]);
    const view = within(container);

    expect(view.getByRole("link", { name: /Activity/i })).toBeInTheDocument();
    expect(view.getByText("6")).toBeInTheDocument();
  });
});

function formatPace(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value);
}
