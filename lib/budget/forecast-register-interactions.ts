import {
  findCategoryReserveAudit,
  isExpenseCategoryPlanningRow,
  type CategoryReserveAuditRow,
  type ForecastRegisterLine,
  type ForecastRowInteractionType,
} from "@/lib/budget/forecast-register";
import { normalizeCategoryIdentity } from "@/lib/budget/utils";
import type { BudgetItem } from "@/lib/types/budget";

export type { ForecastRowInteractionType };

export function getForecastLineInteractionType(
  line: Pick<ForecastRegisterLine, "interactionType">,
): ForecastRowInteractionType {
  return line.interactionType;
}

export function isRealEditableForecastLine(line: ForecastRegisterLine): boolean {
  return line.interactionType === "real_item" && line.budgetItemId !== null;
}

export function findCategoryPlanningBudgetItemId(
  items: BudgetItem[],
  category: string,
): string | null {
  const normalized = normalizeCategoryIdentity(category);
  for (const item of items) {
    if (
      isExpenseCategoryPlanningRow(item) &&
      normalizeCategoryIdentity(item.category) === normalized
    ) {
      return item.id;
    }
  }
  return null;
}

export { findCategoryReserveAudit };

export function resolveCategoryReserveForLine(
  line: ForecastRegisterLine,
  audits: CategoryReserveAuditRow[],
): CategoryReserveAuditRow | null {
  if (line.interactionType !== "category_reserve") {
    return null;
  }
  return line.categoryReserve ?? findCategoryReserveAudit(audits, line.category);
}
