"use client";

import { createCategoryId } from "@/lib/spending-plan/spending-plan-context";
import { spendingPlanFrequencyLabels } from "@/lib/spending-plan/constants";
import { getBiweeklyCycleContaining } from "@/lib/spending-plan/default-plan";
import { getTodayIsoDate } from "@/lib/spending-plan/budget-ledger";
import type {
  SpendingPlanCategoryFormValues,
  SpendingPlanFormValues,
  SpendingPlanFrequency,
  SpendingPlanView,
} from "@/lib/types/spending-plan-ui";
import { useState } from "react";

const inputClassName =
  "mt-1.5 w-full rounded-xl border border-sage-200 bg-cream px-4 py-2.5 text-sage-700 outline-none focus:border-rosie-400 focus:ring-2 focus:ring-rosie-100";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50";

const defaultCategoryNames = [
  "Everything Else",
  "Dining Out",
  "Shopping",
  "Gas",
  "Groceries",
  "Coffee",
];

function buildInitialCategories(plan?: SpendingPlanView): SpendingPlanCategoryFormValues[] {
  if (plan) {
    return plan.categories.map((category) => ({
      id: category.id,
      category: category.category,
      budget: String(category.budget),
      includedInTodaysPace: category.includedInTodaysPace,
    }));
  }

  return [
    {
      id: createCategoryId(),
      category: "Everything Else",
      budget: "200",
      includedInTodaysPace: true,
    },
    {
      id: createCategoryId(),
      category: "Dining Out",
      budget: "60",
      includedInTodaysPace: true,
    },
    {
      id: createCategoryId(),
      category: "Shopping",
      budget: "65",
      includedInTodaysPace: true,
    },
    {
      id: createCategoryId(),
      category: "Gas",
      budget: "100",
      includedInTodaysPace: false,
    },
  ];
}

function buildInitialValues(plan?: SpendingPlanView): SpendingPlanFormValues {
  if (!plan) {
    const cycle = getBiweeklyCycleContaining(getTodayIsoDate());
    return {
      name: "",
      frequency: "every_2_weeks",
      cycleStartDate: cycle.start,
      cycleEndDate: cycle.end,
      categories: buildInitialCategories(),
      status: "active",
    };
  }

  return {
    name: plan.name,
    frequency: plan.frequency,
    cycleStartDate: plan.cycleStartDate,
    cycleEndDate: plan.cycleEndDate,
    categories: buildInitialCategories(plan),
    status: plan.status,
  };
}

type SpendingPlanFormModalProps = {
  mode: "add" | "edit";
  plan?: SpendingPlanView;
  onClose: () => void;
  onSubmit: (values: SpendingPlanFormValues) => void;
};

export default function SpendingPlanFormModal({
  mode,
  plan,
  onClose,
  onSubmit,
}: SpendingPlanFormModalProps) {
  const [form, setForm] = useState(() => buildInitialValues(plan));

  const updateCategory = (
    categoryId: string,
    patch: Partial<SpendingPlanCategoryFormValues>,
  ) => {
    setForm((current) => ({
      ...current,
      categories: current.categories.map((entry) =>
        entry.id === categoryId ? { ...entry, ...patch } : entry,
      ),
    }));
  };

  const addCategory = () => {
    setForm((current) => ({
      ...current,
      categories: [
        ...current.categories,
        {
          id: createCategoryId(),
          category: "New category",
          budget: "0",
          includedInTodaysPace: true,
        },
      ],
    }));
  };

  const removeCategory = (categoryId: string) => {
    setForm((current) => ({
      ...current,
      categories: current.categories.filter((entry) => entry.id !== categoryId),
    }));
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onSubmit(form);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-sage-900/40 p-4 sm:items-center">
      <button type="button" aria-label="Close dialog" className="absolute inset-0" onClick={onClose} />
      <div className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-sage-100 bg-white p-6 shadow-xl">
        <h2 className="text-xl font-semibold text-sage-700">
          {mode === "add" ? "Add Spending Plan" : "Edit Spending Plan"}
        </h2>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          <label className="block text-sm font-medium text-sage-700">
            Plan name
            <input
              required
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              className={inputClassName}
            />
          </label>

          <label className="block text-sm font-medium text-sage-700">
            Cycle frequency
            <select
              value={form.frequency}
              onChange={(event) =>
                setForm({
                  ...form,
                  frequency: event.target.value as SpendingPlanFrequency,
                })
              }
              className={inputClassName}
            >
              {Object.entries(spendingPlanFrequencyLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-sage-700">
              Current cycle start date
              <input
                type="date"
                required
                value={form.cycleStartDate}
                onChange={(event) =>
                  setForm({ ...form, cycleStartDate: event.target.value })
                }
                className={inputClassName}
              />
            </label>
            <label className="block text-sm font-medium text-sage-700">
              Current cycle end date
              <input
                type="date"
                required
                value={form.cycleEndDate}
                onChange={(event) =>
                  setForm({ ...form, cycleEndDate: event.target.value })
                }
                className={inputClassName}
              />
            </label>
          </div>

          <fieldset className="space-y-3">
            <legend className="text-sm font-medium text-sage-700">Categories</legend>
            {form.categories.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl border border-sage-100 bg-cream/30 p-3 space-y-2"
              >
                <label className="block text-sm font-medium text-sage-700">
                  Category name
                  <input
                    required
                    list="spending-plan-category-suggestions"
                    value={entry.category}
                    onChange={(event) =>
                      updateCategory(entry.id, { category: event.target.value })
                    }
                    className={inputClassName}
                  />
                </label>
                <label className="block text-sm font-medium text-sage-700">
                  Budget
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={entry.budget}
                    onChange={(event) =>
                      updateCategory(entry.id, { budget: event.target.value })
                    }
                    className={inputClassName}
                  />
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-sage-700">
                  <input
                    type="checkbox"
                    checked={entry.includedInTodaysPace}
                    onChange={(event) =>
                      updateCategory(entry.id, {
                        includedInTodaysPace: event.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded border-sage-300 text-rosie-500"
                  />
                  Included in Today&apos;s Pace
                </label>
                {form.categories.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => removeCategory(entry.id)}
                    className={secondaryButtonClassName}
                  >
                    Remove category
                  </button>
                ) : null}
              </div>
            ))}
            <datalist id="spending-plan-category-suggestions">
              {defaultCategoryNames.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
            <button type="button" onClick={addCategory} className={secondaryButtonClassName}>
              Add category
            </button>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-sage-700">Status</legend>
            <div className="flex gap-4 text-sm">
              {(["active", "archived"] as const).map((status) => (
                <label key={status} className="flex items-center gap-2 capitalize">
                  <input
                    type="radio"
                    name="planStatus"
                    checked={form.status === status}
                    onChange={() => setForm({ ...form, status })}
                    className="h-4 w-4 border-sage-300 text-rosie-500"
                  />
                  {status}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} className={secondaryButtonClassName}>
              Cancel
            </button>
            <button type="submit" className={primaryButtonClassName}>
              {mode === "add" ? "Add plan" : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
