/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import ForecastRegisterLineActions from "@/components/forecast-register-line-actions";
import type { ForecastRegisterLine } from "@/lib/budget/forecast-register";
import type { BudgetItem } from "@/lib/types/budget";
import type { MouseEvent, ReactNode } from "react";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
    className,
  }: {
    href: string;
    children: ReactNode;
    onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
    className?: string;
  }) => (
    <a href={href} onClick={onClick} className={className}>
      {children}
    </a>
  ),
}));

const secondaryButtonClassName = "secondary-btn";

function makeLine(
  overrides: Partial<ForecastRegisterLine> & Pick<ForecastRegisterLine, "interactionType">,
): ForecastRegisterLine {
  const sourceItem =
    overrides.sourceItem ??
    (overrides.budgetItemId
      ? ({
          id: overrides.budgetItemId,
          name: "Camper Payment",
          category: "Recreation",
          type: "bill",
          budget_amount: 250,
          actual_amount: null,
          paid: false,
        } as BudgetItem)
      : null);

  return {
    id: overrides.id ?? "line-1",
    kind: "scheduled_expense",
    label: "Camper Payment",
    category: "Recreation",
    transactionDate: "2026-08-20",
    forecastDelta: -250,
    forecastRunningBalance: 750,
    isCalculatedReserve: false,
    sourceItem,
    overBy: null,
    role: "scheduled_bill",
    budgetItemId: null,
    categoryReserve: null,
    cycleDateRangeLabel: null,
    ...overrides,
    spendingPlanId: overrides.spendingPlanId ?? null,
    cycleStartDate: overrides.cycleStartDate ?? null,
    cycleEndDate: overrides.cycleEndDate ?? null,
  };
}

afterEach(() => {
  cleanup();
});

describe("ForecastRegisterLineActions", () => {
  it("opens editor for uncleared Camper Payment (real_item)", async () => {
    const user = userEvent.setup();
    const onEditBudgetItem = vi.fn();

    render(
      <ForecastRegisterLineActions
        line={makeLine({
          interactionType: "real_item",
          budgetItemId: "camper-1",
        })}
        isPending={false}
        categoryPlanningItemId={null}
        onEditBudgetItem={onEditBudgetItem}
        onViewCategoryBreakdown={() => {}}
        secondaryButtonClassName={secondaryButtonClassName}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(onEditBudgetItem).toHaveBeenCalledWith("camper-1");
  });

  it("opens editor for unpaid expected bookkeeping income", async () => {
    const user = userEvent.setup();
    const onEditBudgetItem = vi.fn();

    render(
      <ForecastRegisterLineActions
        line={makeLine({
          id: "income-1",
          interactionType: "real_item",
          budgetItemId: "book-2",
          kind: "scheduled_income",
          label: "Bookkeeping client B",
          forecastDelta: 120,
        })}
        isPending={false}
        categoryPlanningItemId={null}
        onEditBudgetItem={onEditBudgetItem}
        onViewCategoryBreakdown={() => {}}
        secondaryButtonClassName={secondaryButtonClassName}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(onEditBudgetItem).toHaveBeenCalledWith("book-2");
  });

  it("opens editor for future allowance (real_item)", async () => {
    const user = userEvent.setup();
    const onEditBudgetItem = vi.fn();

    render(
      <ForecastRegisterLineActions
        line={makeLine({
          interactionType: "real_item",
          budgetItemId: "allowance-1",
          label: "Jennifer's Allowance",
        })}
        isPending={false}
        categoryPlanningItemId={null}
        onEditBudgetItem={onEditBudgetItem}
        onViewCategoryBreakdown={() => {}}
        secondaryButtonClassName={secondaryButtonClassName}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(onEditBudgetItem).toHaveBeenCalledWith("allowance-1");
  });

  it("does not offer transaction Edit for category reserve", () => {
    render(
      <ForecastRegisterLineActions
        line={makeLine({
          interactionType: "category_reserve",
          label: "Shopping — Remaining Budget",
          isCalculatedReserve: true,
          sourceItem: null,
          categoryReserve: {
            category: "Shopping",
            categoryBudget: 65,
            clearedSpending: 30,
            pendingSpending: 0,
            remainingReserve: 35,
            overBy: 0,
            usesReserveModel: true,
          },
        })}
        isPending={false}
        categoryPlanningItemId="shop-plan"
        onEditBudgetItem={vi.fn()}
        onViewCategoryBreakdown={vi.fn()}
        secondaryButtonClassName={secondaryButtonClassName}
      />,
    );

    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View category" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit category budget" })).toBeInTheDocument();
  });

  it("links Spending Plan reserve to Spending Plan page", () => {
    render(
      <ForecastRegisterLineActions
        line={makeLine({
          interactionType: "spending_plan_reserve",
          label: "Current Spending Plan remaining",
          isCalculatedReserve: true,
          sourceItem: null,
        })}
        isPending={false}
        categoryPlanningItemId={null}
        onEditBudgetItem={vi.fn()}
        onViewCategoryBreakdown={vi.fn()}
        secondaryButtonClassName={secondaryButtonClassName}
      />,
    );

    const link = screen.getByRole("link", { name: "View Spending Plan" });
    expect(link).toHaveAttribute("href", "/dashboard/spending-plan");
  });

  it("Edit control is keyboard focusable for real items", () => {
    render(
      <ForecastRegisterLineActions
        line={makeLine({
          interactionType: "real_item",
          budgetItemId: "camper-1",
        })}
        isPending={false}
        categoryPlanningItemId={null}
        onEditBudgetItem={vi.fn()}
        onViewCategoryBreakdown={() => {}}
        secondaryButtonClassName={secondaryButtonClassName}
      />,
    );

    expect(screen.getByRole("button", { name: "Edit" })).not.toHaveAttribute("disabled");
  });
});
