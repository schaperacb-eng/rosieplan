"use client";

import { createCategory } from "@/app/dashboard/categories/actions";
import {
  ADD_NEW_CATEGORY_VALUE,
  buildCategoryOptions,
  categoryTypeOptions,
  filterCategoriesForItemType,
} from "@/lib/categories/utils";
import type { BudgetItemType } from "@/lib/types/budget";
import type { Category, CategoryType } from "@/lib/types/category";
import { useEffect, useMemo, useState, useTransition, type ChangeEvent } from "react";
import { createPortal } from "react-dom";

const inputClassName =
  "mt-1.5 w-full rounded-xl border border-sage-200 bg-cream px-4 py-2.5 text-sage-700 outline-none transition-colors focus:border-rosie-400 focus:ring-2 focus:ring-rosie-100";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 disabled:cursor-not-allowed disabled:opacity-60";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50 disabled:cursor-not-allowed disabled:opacity-60";

type CategorySelectProps = {
  id: string;
  value: string;
  itemType: BudgetItemType;
  categories: Category[];
  disabled?: boolean;
  onChange: (categoryName: string) => void;
  onCategoryCreated: (category: Category) => void;
};

export default function CategorySelect({
  id,
  value,
  itemType,
  categories,
  disabled = false,
  onChange,
  onCategoryCreated,
}: CategorySelectProps) {
  const [isPending, startTransition] = useTransition();
  const [showAddModal, setShowAddModal] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryType, setNewCategoryType] = useState<CategoryType>(
    itemType === "income" ? "income" : "expense",
  );
  const [isMounted, setIsMounted] = useState(false);

  const options = useMemo(
    () => buildCategoryOptions(categories, itemType, value),
    [categories, itemType, value],
  );

  const savedCategoriesForType = useMemo(
    () => filterCategoriesForItemType(categories, itemType),
    [categories, itemType],
  );

  const hasSavedCategories = savedCategoriesForType.length > 0;

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    setNewCategoryType(itemType === "income" ? "income" : "expense");
  }, [itemType]);

  useEffect(() => {
    if (!showAddModal) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowAddModal(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showAddModal]);

  const openAddModal = () => {
    setModalError(null);
    setNewCategoryName("");
    setNewCategoryType(itemType === "income" ? "income" : "expense");
    setShowAddModal(true);
  };

  const handleSelectChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const selectedValue = event.target.value;

    if (selectedValue === ADD_NEW_CATEGORY_VALUE) {
      event.target.value = value;
      openAddModal();
      return;
    }

    onChange(selectedValue);
  };

  const handleCreateCategory = () => {
    setModalError(null);
    startTransition(async () => {
      const result = await createCategory({
        name: newCategoryName,
        category_type: newCategoryType,
      });

      if (result.error) {
        setModalError(result.error);
        return;
      }

      if (result.category) {
        onCategoryCreated(result.category);
        onChange(result.category.name);
      }

      setShowAddModal(false);
      setNewCategoryName("");
    });
  };

  const modal = showAddModal ? (
    <div className="fixed inset-0 z-[200] flex items-end justify-center bg-sage-900/40 p-4 sm:items-center">
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0"
        onClick={() => setShowAddModal(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-add-category-title`}
        className="relative z-10 max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-sage-100 bg-white p-6 shadow-xl sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <h3
          id={`${id}-add-category-title`}
          className="text-lg font-semibold text-sage-700"
        >
          Add New Category
        </h3>
        <p className="mt-2 text-sm text-sage-600">
          Your budget item stays as you left it while you add a category.
        </p>

        {modalError && (
          <p className="mt-4 rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-600">
            {modalError}
          </p>
        )}

        <form
          className="mt-4 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            handleCreateCategory();
          }}
        >
          <div>
            <label
              htmlFor={`${id}-new-category-name`}
              className="block text-sm font-medium text-sage-700"
            >
              Category Name
            </label>
            <input
              id={`${id}-new-category-name`}
              required
              autoFocus
              value={newCategoryName}
              onChange={(event) => setNewCategoryName(event.target.value)}
              className={inputClassName}
              placeholder="e.g. Groceries"
            />
          </div>
          <div>
            <label
              htmlFor={`${id}-new-category-type`}
              className="block text-sm font-medium text-sage-700"
            >
              Applies To
            </label>
            <select
              id={`${id}-new-category-type`}
              value={newCategoryType}
              onChange={(event) =>
                setNewCategoryType(event.target.value as CategoryType)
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

          <div className="flex flex-wrap gap-2 pt-2">
            <button type="submit" disabled={isPending} className={primaryButtonClassName}>
              {isPending ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => setShowAddModal(false)}
              className={secondaryButtonClassName}
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  ) : null;

  return (
    <>
      <div>
        <label htmlFor={id} className="block text-sm font-medium text-sage-700">
          Category
        </label>
        <select
          id={id}
          required
          disabled={disabled || isPending}
          value={value}
          onChange={handleSelectChange}
          className={inputClassName}
        >
          <option value="" disabled>
            Select a category
          </option>
          {options.map((category) => (
            <option key={category.id} value={category.name}>
              {category.id.startsWith("legacy-")
                ? `${category.name} (saved on item)`
                : category.name}
            </option>
          ))}
          <option value={ADD_NEW_CATEGORY_VALUE}>+ Add New Category</option>
        </select>
        {!hasSavedCategories && (
          <p className="mt-2 text-sm text-sage-600">No saved categories yet.</p>
        )}
      </div>

      {isMounted && modal ? createPortal(modal, document.body) : null}
    </>
  );
}
