import { describe, expect, it } from "vitest";
import { buildBudgetForecastView } from "@/lib/budget/forecast-register";
import {
  findCategoryPlanningBudgetItemId,
  isRealEditableForecastLine,
} from "@/lib/budget/forecast-register-interactions";
import type { BudgetItem } from "@/lib/types/budget";

function makeItem(
  overrides: Partial<BudgetItem> & Pick<BudgetItem, "id" | "name" | "type" | "budget_amount">,
): BudgetItem {
  return {
    budget_id: "budget-1",
    user_id: "user-1",
    category: "General",
    actual_amount: null,
    paid: false,
    transaction_date: "2026-08-04",
    savings_account_id: null,
    savings_direction: null,
    loan_id: null,
    loan_payment_type: null,
    principal_override: null,
    interest_override: null,
    extra_principal_amount: 0,
    loan_payment_processed: false,
    created_at: "2026-08-01T00:00:00Z",
    ...overrides,
  };
}

describe("forecast register interactions", () => {
  it("marks category reserve lines as read-only", () => {
    const items = [
      makeItem({
        id: "shop-budget",
        name: "Shopping",
        category: "Shopping",
        type: "expense",
        budget_amount: 65,
        transaction_date: "2026-08-01",
      }),
    ];
    const view = buildBudgetForecastView(500, items);
    const reserve = view.forecastLines.find((line) =>
      line.label.includes("Remaining Budget"),
    );
    expect(reserve?.interactionType).toBe("category_reserve");
    expect(isRealEditableForecastLine(reserve!)).toBe(false);
  });

  it("finds category planning budget item for reserve edit link", () => {
    const items = [
      makeItem({
        id: "shop-budget",
        name: "Shopping",
        category: "Shopping",
        type: "expense",
        budget_amount: 65,
        transaction_date: "2026-08-01",
      }),
    ];
    expect(findCategoryPlanningBudgetItemId(items, "Shopping")).toBe("shop-budget");
  });
});
