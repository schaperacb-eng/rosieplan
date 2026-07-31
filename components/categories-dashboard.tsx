"use client";

import {
  createCategory,
  deleteCategory,
  updateCategory,
} from "@/app/dashboard/categories/actions";
import { categoryTypeOptions, getCategoryTypeLabel } from "@/lib/categories/utils";
import type { Category, CategoryType } from "@/lib/types/category";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

const inputClassName =
  "mt-1.5 w-full rounded-xl border border-sage-200 bg-cream px-4 py-2.5 text-sage-700 outline-none transition-colors focus:border-rosie-400 focus:ring-2 focus:ring-rosie-100";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50 disabled:cursor-not-allowed disabled:opacity-60";

const dangerButtonClassName =
  "rounded-full border border-rosie-200 bg-white px-4 py-2 text-sm font-medium text-rosie-600 transition-colors hover:bg-rosie-50 disabled:cursor-not-allowed disabled:opacity-60";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 disabled:cursor-not-allowed disabled:opacity-60";

type CategoriesDashboardProps = {
  categories: Category[];
  userEmail: string;
};

export default function CategoriesDashboard({
  categories,
  userEmail,
}: CategoriesDashboardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  const runAction = (
    action: () => Promise<{ error?: string }>,
    onSuccess?: () => void,
  ) => {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result.error) {
        setError(result.error);
      } else {
        onSuccess?.();
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-rosie-500">Category library</p>
          <h1 className="mt-1 text-3xl font-bold text-sage-700">Categories</h1>
          <p className="mt-2 text-sage-600">
            Signed in as{" "}
            <span className="font-medium text-sage-700">{userEmail}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingCategoryId(null);
            setShowAddForm(true);
          }}
          disabled={isPending}
          className={primaryButtonClassName}
        >
          + Add Category
        </button>
      </div>

      {error && (
        <p className="rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-600">
          {error}
        </p>
      )}

      {showAddForm && (
        <CategoryFormCard
          title="Add category"
          isPending={isPending}
          onCancel={() => setShowAddForm(false)}
          onSubmit={(formData) =>
            runAction(() => createCategory(formData), () => setShowAddForm(false))
          }
        />
      )}

      <section className="rounded-2xl border border-sage-100 bg-white shadow-sm">
        <div className="border-b border-sage-100 px-6 py-4">
          <h2 className="text-lg font-semibold text-sage-700">Saved categories</h2>
        </div>

        {categories.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="font-medium text-sage-700">No saved categories yet</p>
            <p className="mt-2 text-sm text-sage-600">
              Add categories here or directly from a budget item using{" "}
              <span className="font-medium">+ Add New Category</span>.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-sage-100">
            {categories.map((category) =>
              editingCategoryId === category.id ? (
                <div key={category.id} className="p-6">
                  <CategoryFormCard
                    title="Edit category"
                    initialValues={{
                      name: category.name,
                      category_type: category.category_type,
                    }}
                    isPending={isPending}
                    onCancel={() => setEditingCategoryId(null)}
                    onSubmit={(formData) =>
                      runAction(
                        () => updateCategory(category.id, formData),
                        () => setEditingCategoryId(null),
                      )
                    }
                  />
                </div>
              ) : (
                <div
                  key={category.id}
                  className="flex flex-col gap-4 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-medium text-sage-700">{category.name}</p>
                    <p className="mt-1 text-sm text-sage-600">
                      Applies to: {getCategoryTypeLabel(category.category_type)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => {
                        setShowAddForm(false);
                        setEditingCategoryId(category.id);
                      }}
                      className={secondaryButtonClassName}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => {
                        const confirmed = window.confirm(
                          `Delete "${category.name}"? Existing ledger rows will keep their saved category text.`,
                        );
                        if (!confirmed) {
                          return;
                        }
                        runAction(() => deleteCategory(category.id));
                      }}
                      className={dangerButtonClassName}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ),
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function CategoryFormCard({
  title,
  initialValues,
  isPending,
  onCancel,
  onSubmit,
}: {
  title: string;
  initialValues?: { name: string; category_type: CategoryType };
  isPending: boolean;
  onCancel: () => void;
  onSubmit: (formData: { name: string; category_type: CategoryType }) => void;
}) {
  const [name, setName] = useState(initialValues?.name ?? "");
  const [categoryType, setCategoryType] = useState<CategoryType>(
    initialValues?.category_type ?? "expense",
  );

  return (
    <section className="rounded-2xl border border-sage-100 bg-cream/40 p-6">
      <h3 className="text-lg font-semibold text-sage-700">{title}</h3>
      <form
        className="mt-4 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit({ name, category_type: categoryType });
        }}
      >
        <div>
          <label htmlFor="category-name" className="block text-sm font-medium text-sage-700">
            Category name
          </label>
          <input
            id="category-name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={inputClassName}
          />
        </div>
        <div>
          <label htmlFor="category-type" className="block text-sm font-medium text-sage-700">
            Applies to
          </label>
          <select
            id="category-type"
            value={categoryType}
            onChange={(event) =>
              setCategoryType(event.target.value as CategoryType)
            }
            className={inputClassName}
          >
            {categoryTypeOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={isPending} className={primaryButtonClassName}>
            {isPending ? "Saving..." : "Save"}
          </button>
          <button type="button" disabled={isPending} onClick={onCancel} className={secondaryButtonClassName}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
