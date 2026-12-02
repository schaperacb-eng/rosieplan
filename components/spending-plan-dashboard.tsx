"use client";

import SpendingPlanCategoryTable from "@/components/spending-plan/spending-plan-category-table";
import SpendingPlanFormModal from "@/components/spending-plan/spending-plan-form-modal";
import { spendingPlanFrequencyLabels } from "@/lib/spending-plan/constants";
import { useSpendingPlan } from "@/lib/spending-plan/spending-plan-context";
import {
  computeSpendingPlanMetrics,
  formatCycleDateRange,
  formatShortDate,
  formatSpendingPlanCurrency,
  getFlexibleCategories,
  getPaceStatusLabel,
  getTrackedCategories,
  roundPace,
} from "@/lib/spending-plan/utils";
import type { SpendingPlanView } from "@/lib/types/spending-plan-ui";
import { useMemo, useState } from "react";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rosie-400";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rosie-400";

type ModalMode =
  | { kind: "closed" }
  | { kind: "add" }
  | { kind: "edit"; plan: SpendingPlanView };

export default function SpendingPlanDashboard() {
  const { plans, selectedPlanId, selectedPlan, selectPlan, upsertPlan, saveError } =
    useSpendingPlan();
  const [modal, setModal] = useState<ModalMode>({ kind: "closed" });

  const metrics = useMemo(
    () => (selectedPlan ? computeSpendingPlanMetrics(selectedPlan) : null),
    [selectedPlan],
  );

  const flexibleCategories = useMemo(
    () => (selectedPlan ? getFlexibleCategories(selectedPlan) : []),
    [selectedPlan],
  );

  const trackedCategories = useMemo(
    () => (selectedPlan ? getTrackedCategories(selectedPlan) : []),
    [selectedPlan],
  );

  const activePlans = plans.filter((plan) => plan.status === "active");
  const archivedPlans = plans.filter((plan) => plan.status === "archived");

  const hasCycleSpending = (selectedPlan?.recentSpending.length ?? 0) > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-rosie-500">Cycle pacing</p>
          <h1 className="mt-1 text-3xl font-bold text-sage-700">Spending Plan</h1>
          <p className="mt-2 max-w-2xl text-sage-600">
            Today&apos;s Pace uses your Budget activity for categories in this plan. Amounts come
            from actual expenses in the current cycle — nothing is copied from the Budget ledger.
          </p>
        </div>
        <button type="button" onClick={() => setModal({ kind: "add" })} className={primaryButtonClassName}>
          Add Spending Plan
        </button>
      </div>

      {saveError ? (
        <p className="rounded-xl border border-rosie-200 bg-rosie-50 px-4 py-3 text-sm text-rosie-700">
          {saveError}
        </p>
      ) : null}

      <section className="rounded-2xl border border-sage-100 bg-white shadow-sm">
        <div className="border-b border-sage-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-sage-700">Plans</h2>
        </div>
        {plans.length === 0 ? (
          <p className="px-4 py-6 text-sm text-sage-600">No spending plans yet.</p>
        ) : (
          <ul className="divide-y divide-sage-100">
            {[...activePlans, ...archivedPlans].map((plan) => {
              const isSelected = plan.id === selectedPlanId;
              return (
                <li key={plan.id}>
                  <button
                    type="button"
                    onClick={() => selectPlan(plan.id)}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-rosie-400 ${
                      isSelected ? "bg-rosie-50/80" : "hover:bg-cream/50"
                    }`}
                  >
                    <span className="font-medium text-sage-800">{plan.name}</span>
                    {plan.status === "archived" ? (
                      <span className="rounded-full bg-sage-100 px-2 py-0.5 text-xs text-sage-600">
                        Archived
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {!selectedPlan || !metrics ? (
        <p className="text-sm text-sage-600">Select a spending plan.</p>
      ) : selectedPlan.status === "archived" ? (
        <section className="rounded-2xl border border-dashed border-sage-200 bg-white px-6 py-10 text-center">
          <h2 className="text-lg font-semibold text-sage-700">This plan is archived</h2>
          <p className="mt-2 text-sm text-sage-600">
            Archived plans stay on file for reference. Reactivate or choose an active plan to track
            today&apos;s pace.
          </p>
        </section>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-sage-800">{selectedPlan.name}</h2>
            <button
              type="button"
              onClick={() => setModal({ kind: "edit", plan: selectedPlan })}
              className={secondaryButtonClassName}
            >
              Edit plan
            </button>
          </div>

          <section className="rounded-2xl border border-sage-100 bg-white p-5 shadow-sm">
            <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-sage-500">Cycle frequency</dt>
                <dd className="text-sage-800">
                  {spendingPlanFrequencyLabels[selectedPlan.frequency]}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-sage-500">Cycle dates</dt>
                <dd className="text-sage-800">
                  {formatCycleDateRange(selectedPlan.cycleStartDate, selectedPlan.cycleEndDate)}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-2xl border border-rosie-100 bg-gradient-to-b from-white to-rosie-50/40 p-6 shadow-sm">
            <p className="text-sm font-medium text-sage-600">Today&apos;s Pace</p>
            <p className="mt-1 text-4xl font-bold tabular-nums tracking-tight text-sage-800 sm:text-5xl">
              {formatSpendingPlanCurrency(
                metrics.isFlexibleOverBudget ? 0 : roundPace(metrics.currentDailyPace),
              )}
            </p>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-sage-600">
              Stay under this amount today to stay on pace for flexible spending categories (from
              Budget actuals in this cycle).
            </p>
            {metrics.isFlexibleOverBudget ? (
              <p className="mt-3 text-sm font-medium text-rosie-600">
                Flexible spending is over budget by{" "}
                {formatSpendingPlanCurrency(metrics.flexibleOverBudgetAmount)}.
              </p>
            ) : null}

            <div className="mt-5 inline-flex rounded-full bg-white px-3 py-1 text-sm font-medium text-sage-700 ring-1 ring-sage-100">
              {getPaceStatusLabel(metrics.paceStatus)}
            </div>

            <dl className="mt-6 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-sage-500">Flexible Remaining</dt>
                <dd className="font-semibold tabular-nums text-sage-800">
                  {formatSpendingPlanCurrency(Math.max(0, metrics.flexibleRemaining))}
                </dd>
              </div>
              <div>
                <dt className="text-sage-500">Days Remaining</dt>
                <dd className="font-semibold tabular-nums text-sage-800">{metrics.daysRemaining}</dd>
              </div>
              <div>
                <dt className="text-sage-500">Flexible Spent This Cycle</dt>
                <dd className="font-semibold tabular-nums text-sage-800">
                  {formatSpendingPlanCurrency(metrics.flexibleSpent)}
                </dd>
              </div>
              <div>
                <dt className="text-sage-500">Original Daily Pace</dt>
                <dd className="font-semibold tabular-nums text-sage-800">
                  {formatSpendingPlanCurrency(roundPace(metrics.originalDailyPace))}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-xl border border-sage-100 bg-cream/40 px-4 py-3 text-sm text-sage-700">
            <p className="font-medium text-sage-800">Tracked Categories total</p>
            <dl className="mt-2 grid grid-cols-3 gap-3">
              <div>
                <dt className="text-xs text-sage-500">Tracked Budget</dt>
                <dd className="tabular-nums font-medium">
                  {formatSpendingPlanCurrency(metrics.trackedBudget)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-sage-500">Tracked Spent</dt>
                <dd className="tabular-nums font-medium">
                  {formatSpendingPlanCurrency(metrics.trackedSpent)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-sage-500">Tracked Remaining</dt>
                <dd className="tabular-nums font-medium">
                  {formatSpendingPlanCurrency(metrics.trackedRemaining)}
                </dd>
              </div>
            </dl>
          </section>

          <SpendingPlanCategoryTable
            title="Flexible Spending"
            description="Included in Today's Pace — these categories determine how much you can spend today."
            categories={flexibleCategories}
          />

          <SpendingPlanCategoryTable
            title="Tracked Categories"
            description="Shown for awareness — spending here does not change Today's Pace."
            categories={trackedCategories}
          />

          <section className="rounded-2xl border border-sage-100 bg-white shadow-sm">
            <div className="border-b border-sage-100 px-4 py-3">
              <h3 className="text-sm font-semibold text-sage-700">Budget activity this cycle</h3>
              <p className="mt-1 text-xs text-sage-500">
                Actual expenses from your Budget ledger in plan categories for this cycle.
              </p>
            </div>
            {!hasCycleSpending ? (
              <p className="px-4 py-8 text-center text-sm text-sage-600">
                No actual expenses in this cycle yet for your plan categories. Add expenses on the
                Budget tab with a transaction date in this cycle to see them here.
              </p>
            ) : (
              <ul className="divide-y divide-sage-100">
                {selectedPlan.recentSpending.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-col gap-1 px-4 py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="font-medium text-sage-800">{row.merchant}</span>
                    <span className="text-sage-600">
                      {formatShortDate(row.date)} · {row.category}
                    </span>
                    <span className="tabular-nums text-sage-800">
                      {formatSpendingPlanCurrency(row.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {modal.kind === "add" && (
        <SpendingPlanFormModal
          mode="add"
          onClose={() => setModal({ kind: "closed" })}
          onSubmit={(values) => {
            void upsertPlan(values);
          }}
        />
      )}

      {modal.kind === "edit" && (
        <SpendingPlanFormModal
          mode="edit"
          plan={modal.plan}
          onClose={() => setModal({ kind: "closed" })}
          onSubmit={(values) => {
            void upsertPlan(values, modal.plan.id);
          }}
        />
      )}
    </div>
  );
}
