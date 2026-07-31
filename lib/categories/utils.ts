import type { BudgetItemType } from "@/lib/types/budget";
import type { Category, CategoryType } from "@/lib/types/category";

export const ADD_NEW_CATEGORY_VALUE = "__add_new_category__";

export const categoryTypeOptions: { value: CategoryType; label: string }[] = [
  { value: "income", label: "Income" },
  { value: "expense", label: "Expense" },
  { value: "both", label: "Both" },
];

export function normalizeCategoryName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function getCategoryTypeLabel(categoryType: CategoryType): string {
  return (
    categoryTypeOptions.find((option) => option.value === categoryType)?.label ??
    categoryType
  );
}

export function isIncomeItemType(type: BudgetItemType): boolean {
  return type === "income";
}

export function filterCategoriesForItemType(
  categories: Category[],
  itemType: BudgetItemType,
): Category[] {
  const isIncome = isIncomeItemType(itemType);

  return [...categories]
    .filter((category) => {
      if (isIncome) {
        return (
          category.category_type === "income" || category.category_type === "both"
        );
      }

      return (
        category.category_type === "expense" || category.category_type === "both"
      );
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

export function buildCategoryOptions(
  categories: Category[],
  itemType: BudgetItemType,
  selectedCategory: string,
): Category[] {
  const filtered = filterCategoriesForItemType(categories, itemType);
  const names = new Set(filtered.map((category) => category.name));

  if (selectedCategory && !names.has(selectedCategory)) {
    return [
      {
        id: `legacy-${selectedCategory}`,
        user_id: "",
        name: selectedCategory,
        category_type: "both",
        created_at: "",
      },
      ...filtered,
    ];
  }

  return filtered;
}

export function findDuplicateCategory(
  categories: Category[],
  name: string,
  excludeId?: string,
): Category | undefined {
  const normalized = normalizeCategoryName(name);

  return categories.find(
    (category) =>
      category.id !== excludeId &&
      normalizeCategoryName(category.name) === normalized,
  );
}
