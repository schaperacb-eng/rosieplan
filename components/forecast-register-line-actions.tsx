"use client";

import Link from "next/link";
import type { ForecastRegisterLine } from "@/lib/budget/forecast-register";
import { isRealEditableForecastLine } from "@/lib/budget/forecast-register-interactions";

type ForecastRegisterLineActionsProps = {
  line: ForecastRegisterLine;
  isPending: boolean;
  categoryPlanningItemId: string | null;
  onEditBudgetItem: (budgetItemId: string) => void;
  onViewCategoryBreakdown: () => void;
  secondaryButtonClassName: string;
};

export default function ForecastRegisterLineActions({
  line,
  isPending,
  categoryPlanningItemId,
  onEditBudgetItem,
  onViewCategoryBreakdown,
  secondaryButtonClassName,
}: ForecastRegisterLineActionsProps) {
  if (isRealEditableForecastLine(line) && line.budgetItemId) {
    const itemId = line.budgetItemId;
    return (
      <button
        type="button"
        disabled={isPending}
        onClick={(event) => {
          event.stopPropagation();
          onEditBudgetItem(itemId);
        }}
        className={secondaryButtonClassName}
      >
        Edit
      </button>
    );
  }

  if (line.interactionType === "category_reserve") {
    return (
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          disabled={isPending}
          onClick={(event) => {
            event.stopPropagation();
            onViewCategoryBreakdown();
          }}
          className={secondaryButtonClassName}
        >
          View category
        </button>
        {categoryPlanningItemId ? (
          <button
            type="button"
            disabled={isPending}
            onClick={(event) => {
              event.stopPropagation();
              onEditBudgetItem(categoryPlanningItemId);
            }}
            className={secondaryButtonClassName}
          >
            Edit category budget
          </button>
        ) : null}
      </div>
    );
  }

  if (line.interactionType === "spending_plan_reserve") {
    return (
      <Link
        href="/dashboard/spending-plan"
        onClick={(event) => event.stopPropagation()}
        className={`${secondaryButtonClassName} inline-block`}
      >
        View Spending Plan
      </Link>
    );
  }

  return null;
}

export function forecastLineRowIsInteractive(line: ForecastRegisterLine): boolean {
  return isRealEditableForecastLine(line);
}
