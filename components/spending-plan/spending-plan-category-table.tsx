import {
  formatSpendingPlanCurrency,
  getCategoryDisplayRemaining,
} from "@/lib/spending-plan/utils";
import type { SpendingPlanCategoryView } from "@/lib/types/spending-plan-ui";

type SpendingPlanCategoryTableProps = {
  title: string;
  description: string;
  categories: SpendingPlanCategoryView[];
};

export default function SpendingPlanCategoryTable({
  title,
  description,
  categories,
}: SpendingPlanCategoryTableProps) {
  if (categories.length === 0) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-sage-100 bg-white shadow-sm">
      <div className="border-b border-sage-100 px-4 py-3">
        <h3 className="text-sm font-semibold text-sage-700">{title}</h3>
        <p className="mt-1 text-xs text-sage-500">{description}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-left text-sm">
          <thead className="border-b border-sage-100 bg-cream/60 text-xs font-medium uppercase tracking-wide text-sage-500">
            <tr>
              <th className="px-4 py-2">Category</th>
              <th className="px-4 py-2 text-right">Budget</th>
              <th className="px-4 py-2 text-right">Spent</th>
              <th className="px-4 py-2 text-right">Remaining</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sage-100">
            {categories.map((category) => {
              const { remainingDisplay, overBy } = getCategoryDisplayRemaining(category);
              return (
                <tr key={category.id} className="text-sage-700">
                  <td className="px-4 py-2 font-medium">{category.category}</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatSpendingPlanCurrency(category.budget)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {formatSpendingPlanCurrency(category.spent)}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {overBy !== null ? (
                      <span className="text-rosie-600">
                        Over by {formatSpendingPlanCurrency(overBy)}
                      </span>
                    ) : (
                      formatSpendingPlanCurrency(remainingDisplay)
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
