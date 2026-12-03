"use client";

import { formatCurrency } from "@/lib/budget/utils";
import type { CategoryReserveAuditRow } from "@/lib/budget/forecast-register";

type ForecastCategoryReserveDialogProps = {
  audit: CategoryReserveAuditRow | null;
  onClose: () => void;
  onEditCategoryBudget: (budgetItemId: string) => void;
  categoryPlanningItemId: string | null;
  secondaryButtonClassName: string;
};

export default function ForecastCategoryReserveDialog({
  audit,
  onClose,
  onEditCategoryBudget,
  categoryPlanningItemId,
  secondaryButtonClassName,
}: ForecastCategoryReserveDialogProps) {
  if (!audit) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-sage-900/40 p-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-labelledby="category-reserve-title"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl border border-sage-100 bg-white p-6 shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id="category-reserve-title" className="text-lg font-semibold text-sage-800">
          {audit.category} — category reserve
        </h3>
        <p className="mt-1 text-sm text-sage-600">
          Calculated at read time; not a separate budget row.
        </p>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-sage-600">Category budget</dt>
            <dd className="font-medium tabular-nums text-sage-800">
              {formatCurrency(audit.categoryBudget)}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-sage-600">Cleared spending</dt>
            <dd className="font-medium tabular-nums text-sage-800">
              {formatCurrency(audit.clearedSpending)}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-sage-600">Pending spending</dt>
            <dd className="font-medium tabular-nums text-sage-800">
              {formatCurrency(audit.pendingSpending)}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-t border-sage-100 pt-2">
            <dt className="font-medium text-sage-700">Remaining reserve</dt>
            <dd className="font-semibold tabular-nums text-sage-800">
              {formatCurrency(audit.remainingReserve)}
            </dd>
          </div>
          {audit.overBy > 0 ? (
            <div className="flex justify-between gap-4">
              <dt className="text-rosie-600">Over budget</dt>
              <dd className="font-semibold tabular-nums text-rosie-600">
                {formatCurrency(audit.overBy)}
              </dd>
            </div>
          ) : null}
        </dl>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          {categoryPlanningItemId ? (
            <button
              type="button"
              onClick={() => {
                onEditCategoryBudget(categoryPlanningItemId);
                onClose();
              }}
              className={secondaryButtonClassName}
            >
              Edit category budget
            </button>
          ) : null}
          <button type="button" onClick={onClose} className={secondaryButtonClassName}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
