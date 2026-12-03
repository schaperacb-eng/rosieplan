"use client";

import {
  addBudgetItem,
  copyBudgetToNextMonth,
  createBudget,
  deleteBudgetItem,
  toggleBudgetItemCleared,
  updateBeginningBalance,
  updateBudgetItem,
} from "@/app/dashboard/actions";
import { overlayLinkedSpend } from "@/lib/plaid/review";
import {
  buildCategorySummary,
  formatCurrency,
  formatMonthLabel,
  formatTransactionDate,
  normalizeTransactionDate,
  parseBudgetAmountInput,
  shiftMonthKey,
} from "@/lib/budget/utils";
import { applySpendingPlanReservations } from "@/lib/budget/spending-plan-ledger-reservations";
import type { ForecastRegisterResult } from "@/lib/budget/forecast-register";
import { classifyBudgetItem } from "@/lib/budget/forecast-register";
import type { CategoryReserveAuditRow } from "@/lib/budget/forecast-register";
import {
  findCategoryPlanningBudgetItemId,
  resolveCategoryReserveForLine,
} from "@/lib/budget/forecast-register-interactions";
import ForecastCategoryReserveDialog from "@/components/forecast-category-reserve-dialog";
import ForecastRegisterLineActions, {
  forecastLineRowIsInteractive,
} from "@/components/forecast-register-line-actions";
import { getPrimaryActivePlanForPace } from "@/lib/spending-plan/budget-ledger";
import { useSpendingPlan } from "@/lib/spending-plan/spending-plan-context";
import LedgerCategorySummary from "@/components/ledger-category-summary";
import AddBudgetRowCard, { ItemFormFields } from "@/components/add-budget-row-card";
import {
  budgetInputClassName,
  type ItemFormState,
} from "@/lib/budget/item-form";
import type {
  Budget,
  BudgetItem,
  BudgetItemFormData,
  CategorySummary,
  LedgerRow,
  LedgerSummary,
} from "@/lib/types/budget";
import type { Category } from "@/lib/types/category";
import type { Loan, LoanPaymentType } from "@/lib/types/loan";
import type { SavingsAccount } from "@/lib/types/savings";
import {
  isIncompleteSavingsItem,
  normalizeSavingsDirection,
} from "@/lib/savings/utils";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

const inputClassName = budgetInputClassName;

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50 disabled:cursor-not-allowed disabled:opacity-60";

const dangerButtonClassName =
  "rounded-full border border-rosie-200 bg-white px-4 py-2 text-sm font-medium text-rosie-600 transition-colors hover:bg-rosie-50 disabled:cursor-not-allowed disabled:opacity-60";

const ledgerHeaderCellClassName =
  "sticky top-0 z-30 border-b border-sage-100 bg-cream/95 px-3 py-3 font-medium backdrop-blur-sm";

const ledgerFrozenHeaderDateClassName =
  "md:sticky md:left-0 md:z-40 md:min-w-[var(--ledger-date-col-width)] md:w-[var(--ledger-date-col-width)]";

const ledgerFrozenHeaderDescClassName =
  "md:sticky md:left-[var(--ledger-date-col-width)] md:z-40 md:min-w-[var(--ledger-desc-col-width)] md:max-w-[var(--ledger-desc-col-width)] md:shadow-[4px_0_8px_-4px_rgba(79,107,69,0.18)]";

function getLedgerRowSurfaceClasses(
  rowIndex: number,
  isHighlighted: boolean,
  isEditing = false,
): { row: string; stickyCell: string } {
  if (isEditing) {
    return {
      row: "bg-cream/60",
      stickyCell: "bg-cream/60",
    };
  }

  if (isHighlighted) {
    return {
      row: "bg-rosie-50/80 ring-1 ring-inset ring-rosie-200",
      stickyCell: "bg-rosie-50/80",
    };
  }

  if (rowIndex % 2 === 0) {
    return {
      row: "bg-white",
      stickyCell: "bg-white",
    };
  }

  return {
    row: "bg-cream/45",
    stickyCell: "bg-cream/45",
  };
}

type BudgetDashboardProps = {
  monthKey: string;
  budget: Budget | null;
  items: BudgetItem[];
  categories: Category[];
  savingsAccounts: SavingsAccount[];
  activeLoans: Loan[];
  userEmail: string;
  pendingItemIds?: string[];
  linkedSpendByItemId?: Record<string, number>;
};

export default function BudgetDashboard({
  monthKey,
  budget,
  items,
  categories,
  savingsAccounts,
  activeLoans,
  userEmail,
  pendingItemIds = [],
  linkedSpendByItemId = {},
}: BudgetDashboardProps) {
  const router = useRouter();
  const { plans, selectedPlan } = useSpendingPlan();
  const activeSpendingPlan =
    selectedPlan ?? getPrimaryActivePlanForPace(plans);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [copySuccess, setCopySuccess] = useState<{
    message: string;
    nextMonthKey: string;
  } | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [activeLedgerTab, setActiveLedgerTab] = useState<"ledger" | "category-summary">(
    "ledger",
  );
  const [localItems, setLocalItems] = useState(items);
  const [localCategories, setLocalCategories] = useState(categories);
  const serverBeginningBalance = Number(budget?.beginning_balance ?? 0);
  const [localBeginningBalance, setLocalBeginningBalance] = useState(
    serverBeginningBalance,
  );
  const [previousItems, setPreviousItems] = useState(items);
  const [previousCategories, setPreviousCategories] = useState(categories);
  const [previousServerBeginningBalance, setPreviousServerBeginningBalance] =
    useState(serverBeginningBalance);
  const pendingBudgetItemIds = useMemo(() => new Set(pendingItemIds), [pendingItemIds]);

  if (items !== previousItems) {
    setPreviousItems(items);
    setLocalItems(items);
  }

  if (categories !== previousCategories) {
    setPreviousCategories(categories);
    setLocalCategories(categories);
  }

  if (serverBeginningBalance !== previousServerBeginningBalance) {
    setPreviousServerBeginningBalance(serverBeginningBalance);
    setLocalBeginningBalance(serverBeginningBalance);
  }

  const nextMonthKey = shiftMonthKey(monthKey, 1);

  const displayItems = useMemo(
    () =>
      localItems.map((item) =>
        overlayLinkedSpend(
          item,
          Object.hasOwn(linkedSpendByItemId, item.id) ? linkedSpendByItemId[item.id] : undefined,
        ),
      ),
    [localItems, linkedSpendByItemId],
  );

  const { rows, summary, forecastView } = useMemo(
    () =>
      applySpendingPlanReservations(
        localBeginningBalance,
        displayItems,
        activeSpendingPlan,
        undefined,
        plans,
      ),
    [localBeginningBalance, displayItems, activeSpendingPlan, plans],
  );

  const categorySummary = useMemo(
    () => buildCategorySummary(displayItems),
    [displayItems],
  );

  const runAction = (
    action: () => Promise<{ error?: string }>,
    onSuccess?: () => void,
  ) => {
    setError(null);
    setCopySuccess(null);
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

  const goToMonth = (targetMonth: string) => {
    setCopySuccess(null);
    router.push(`/dashboard?month=${targetMonth}`);
  };

  const handleCopyToNextMonth = () => {
    if (!budget) {
      return;
    }

    setError(null);
    setCopySuccess(null);
    startTransition(async () => {
      const result = await copyBudgetToNextMonth(budget.id, monthKey);
      if (result.error) {
        setError(result.error);
        return;
      }

      if (result.message && result.nextMonthKey) {
        setCopySuccess({
          message: result.message,
          nextMonthKey: result.nextMonthKey,
        });
      }

      router.refresh();
    });
  };

  const handleToggleCleared = (itemId: string, cleared: boolean) => {
    setLocalItems((current) =>
      current.map((item) =>
        item.id === itemId ? { ...item, paid: cleared } : item,
      ),
    );

    setError(null);
    startTransition(async () => {
      const result = await toggleBudgetItemCleared(itemId, cleared, monthKey);
      if (result.error) {
        setError(result.error);
        setLocalItems(items);
        return;
      }
      router.refresh();
    });
  };

  const handleCategoryCreated = (category: Category) => {
    setLocalCategories((current) => {
      if (current.some((existing) => existing.id === category.id)) {
        return current;
      }

      return [...current, category].sort((left, right) =>
        left.name.localeCompare(right.name),
      );
    });
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-rosie-500">Monthly ledger</p>
          <h1 className="mt-1 text-3xl font-bold text-sage-700">
            {formatMonthLabel(monthKey)}
          </h1>
          <p className="mt-2 text-sage-600">
            Signed in as{" "}
            <span className="font-medium text-sage-700">{userEmail}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {budget ? (
            <button
              type="button"
              onClick={handleCopyToNextMonth}
              disabled={isPending}
              className="rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isPending ? "Copying..." : "Copy to Next Month"}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => goToMonth(shiftMonthKey(monthKey, -1))}
            className={secondaryButtonClassName}
          >
            Previous month
          </button>
          <button
            type="button"
            onClick={() => goToMonth(nextMonthKey)}
            className={secondaryButtonClassName}
          >
            Next month
          </button>
        </div>
      </div>

      {copySuccess && (
        <div className="rounded-2xl border border-sage-200 bg-sage-50 px-5 py-4">
          <p className="text-sm font-medium text-sage-700">{copySuccess.message}</p>
          <button
            type="button"
            onClick={() => goToMonth(copySuccess.nextMonthKey)}
            className="mt-3 rounded-full bg-rosie-500 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-rosie-600"
          >
            Open {formatMonthLabel(copySuccess.nextMonthKey)}
          </button>
        </div>
      )}

      {error && (
        <p className="rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-600">
          {error}
        </p>
      )}

      {!budget ? (
        <CreateBudgetCard
          monthKey={monthKey}
          isPending={isPending}
          onCreate={(beginningBalance) =>
            runAction(() => createBudget(monthKey, beginningBalance))
          }
        />
      ) : (
        <>
          <BudgetMonthlySummaryGrid summary={summary} />

          <CompactBeginningBalanceControl
            beginningBalance={localBeginningBalance}
            isPending={isPending}
            onSave={(value) => {
              setLocalBeginningBalance(value);
              runAction(() =>
                updateBeginningBalance(budget.id, value, monthKey),
              );
            }}
          />

          <AddBudgetRowCard
            categories={localCategories}
            savingsAccounts={savingsAccounts}
            activeLoans={activeLoans}
            onCategoryCreated={handleCategoryCreated}
            onAdd={(formData) => addBudgetItem(budget.id, monthKey, formData)}
          />

          <LedgerSection
            activeTab={activeLedgerTab}
            onTabChange={setActiveLedgerTab}
            rows={rows}
            forecastView={forecastView}
            forecastEndingBalance={summary.projectedEndingBalance}
            monthKey={monthKey}
            categorySummary={categorySummary}
            categories={localCategories}
            savingsAccounts={savingsAccounts}
            activeLoans={activeLoans}
            isPending={isPending}
            pendingItemIds={pendingBudgetItemIds}
            linkedSpendByItemId={linkedSpendByItemId}
            storedItems={localItems}
            editingItemId={editingItemId}
            onCategoryCreated={handleCategoryCreated}
            onToggleCleared={handleToggleCleared}
            onStartEdit={setEditingItemId}
            onCancelEdit={() => setEditingItemId(null)}
            onSave={(itemId, formData) => {
              setLocalItems((current) =>
                current.map((item) =>
                  item.id === itemId
                    ? {
                        ...item,
                        name: formData.name,
                        category: formData.category,
                        type: formData.type,
                        budget_amount: formData.budget_amount,
                        actual_amount: formData.actual_amount,
                        paid: formData.paid,
                        transaction_date: formData.transaction_date,
                        savings_account_id: formData.savings_account_id,
                        savings_direction: formData.savings_direction,
                        loan_id: formData.loan_id,
                        loan_payment_type: formData.loan_payment_type,
                        principal_override: formData.principal_override,
                        interest_override: formData.interest_override,
                        extra_principal_amount: formData.extra_principal_amount,
                      }
                    : item,
                ),
              );
              runAction(
                () => updateBudgetItem(itemId, monthKey, formData),
                () => setEditingItemId(null),
              );
            }}
            onDelete={(itemId, itemName) => {
              const confirmed = window.confirm(
                `Delete "${itemName}"? This cannot be undone.`,
              );
              if (!confirmed) {
                return;
              }
              const previousItems = localItems;
              setLocalItems((current) =>
                current.filter((item) => item.id !== itemId),
              );
              setError(null);
              startTransition(async () => {
                const result = await deleteBudgetItem(itemId, monthKey);
                if (result.error) {
                  setError(result.error);
                  setLocalItems(previousItems);
                  return;
                }
                setEditingItemId(null);
                router.refresh();
              });
            }}
          />
        </>
      )}
    </div>
  );
}

function CreateBudgetCard({
  monthKey,
  isPending,
  onCreate,
}: {
  monthKey: string;
  isPending: boolean;
  onCreate: (beginningBalance: number) => void;
}) {
  const [beginningBalance, setBeginningBalance] = useState("0");

  return (
    <section className="rounded-2xl border border-sage-100 bg-white p-8 shadow-sm">
      <h2 className="text-xl font-semibold text-sage-700">
        Start {formatMonthLabel(monthKey)}
      </h2>
      <p className="mt-2 text-sage-600">
        Create this month&apos;s ledger with a beginning balance.
      </p>
      <form
        className="mt-6 max-w-md space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          onCreate(Number(beginningBalance));
        }}
      >
        <div>
          <label
            htmlFor="beginning-balance"
            className="block text-sm font-medium text-sage-700"
          >
            Beginning balance
          </label>
          <input
            id="beginning-balance"
            type="number"
            step="0.01"
            required
            value={beginningBalance}
            onChange={(event) => setBeginningBalance(event.target.value)}
            className={inputClassName}
          />
        </div>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-full bg-rosie-500 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Creating..." : "Create ledger"}
        </button>
      </form>
    </section>
  );
}

function CompactBeginningBalanceControl({
  beginningBalance,
  isPending,
  onSave,
}: {
  beginningBalance: number;
  isPending: boolean;
  onSave: (value: number) => void;
}) {
  const [draftValue, setDraftValue] = useState<string | null>(null);
  const value = draftValue ?? String(beginningBalance);

  return (
    <section className="rounded-xl border border-sage-100 bg-white px-4 py-3 shadow-sm">
      <form
        className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(Number(value));
          setDraftValue(null);
        }}
      >
        <label
          htmlFor="beginning-balance-edit"
          className="text-sm font-medium text-sage-600 sm:shrink-0"
        >
          Beginning balance
        </label>
        <input
          id="beginning-balance-edit"
          type="number"
          step="0.01"
          required
          value={value}
          onChange={(event) => setDraftValue(event.target.value)}
          className={`${inputClassName} sm:max-w-[12rem]`}
        />
        <button
          type="submit"
          disabled={isPending}
          className={`${secondaryButtonClassName} sm:shrink-0`}
        >
          {isPending ? "Saving..." : "Save balance"}
        </button>
      </form>
    </section>
  );
}

function summaryValueClassName(value: number): string {
  return value < 0 ? "text-rosie-600" : "text-sage-700";
}

function BudgetMonthlySummaryGrid({ summary }: { summary: LedgerSummary }) {
  const cards: { label: string; value: number }[] = [
    { label: "Budgeted Income", value: summary.budgetedIncome },
    { label: "Actual Income", value: summary.actualIncome },
    { label: "Budgeted Expenses", value: summary.budgetedExpenses },
    { label: "Actual Expenses", value: summary.actualExpenses },
    { label: "Current Bank Balance", value: summary.currentActualBalance },
    {
      label: "Forecast Ending Balance",
      value: summary.projectedEndingBalance,
    },
  ];

  return (
    <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {cards.map((card) => (
        <div
          key={card.label}
          className="rounded-xl border border-sage-100 bg-white px-4 py-3 shadow-sm"
        >
          <p className="text-xs font-medium text-sage-600">{card.label}</p>
          <p className={`mt-1 text-base font-bold ${summaryValueClassName(card.value)}`}>
            {formatCurrency(card.value)}
          </p>
        </div>
      ))}
    </section>
  );
}

function LedgerSection({
  activeTab,
  onTabChange,
  rows,
  forecastView,
  forecastEndingBalance,
  monthKey,
  categorySummary,
  categories,
  savingsAccounts,
  activeLoans,
  isPending,
  pendingItemIds,
  linkedSpendByItemId,
  storedItems,
  editingItemId,
  onCategoryCreated,
  onToggleCleared,
  onStartEdit,
  onCancelEdit,
  onSave,
  onDelete,
}: {
  activeTab: "ledger" | "category-summary";
  onTabChange: (tab: "ledger" | "category-summary") => void;
  rows: LedgerRow[];
  forecastView: ForecastRegisterResult & { currentBankBalance: number };
  forecastEndingBalance: number;
  monthKey: string;
  categorySummary: CategorySummary;
  categories: Category[];
  savingsAccounts: SavingsAccount[];
  activeLoans: Loan[];
  isPending: boolean;
  pendingItemIds: ReadonlySet<string>;
  linkedSpendByItemId: Record<string, number>;
  storedItems: BudgetItem[];
  editingItemId: string | null;
  onCategoryCreated: (category: Category) => void;
  onToggleCleared: (itemId: string, cleared: boolean) => void;
  onStartEdit: (itemId: string) => void;
  onCancelEdit: () => void;
  onSave: (itemId: string, formData: BudgetItemFormData) => void;
  onDelete: (itemId: string, itemName: string) => void;
}) {
  const tabs = [
    { id: "ledger" as const, label: "Ledger" },
    { id: "category-summary" as const, label: "Ledger Category Summary" },
  ];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? "bg-rosie-100 text-rosie-600"
                : "border border-sage-200 bg-white text-sage-600 hover:bg-sage-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "ledger" ? (
        <LedgerTable
          rows={rows}
          forecastView={forecastView}
          forecastEndingBalance={forecastEndingBalance}
          monthKey={monthKey}
          categories={categories}
          savingsAccounts={savingsAccounts}
          activeLoans={activeLoans}
          isPending={isPending}
          pendingItemIds={pendingItemIds}
          linkedSpendByItemId={linkedSpendByItemId}
          storedItems={storedItems}
          editingItemId={editingItemId}
          onCategoryCreated={onCategoryCreated}
          onToggleCleared={onToggleCleared}
          onStartEdit={onStartEdit}
          onCancelEdit={onCancelEdit}
          onSave={onSave}
          onDelete={onDelete}
        />
      ) : (
        <LedgerCategorySummary
          summary={categorySummary}
          monthLabel={formatMonthLabel(monthKey)}
        />
      )}
    </section>
  );
}

function LedgerTable({
  rows,
  forecastView,
  forecastEndingBalance,
  monthKey,
  categories,
  savingsAccounts,
  activeLoans,
  isPending,
  pendingItemIds,
  linkedSpendByItemId,
  storedItems,
  editingItemId,
  onCategoryCreated,
  onToggleCleared,
  onStartEdit,
  onCancelEdit,
  onSave,
  onDelete,
}: {
  rows: LedgerRow[];
  forecastView: ForecastRegisterResult & { currentBankBalance: number };
  forecastEndingBalance: number;
  monthKey: string;
  categories: Category[];
  savingsAccounts: SavingsAccount[];
  activeLoans: Loan[];
  isPending: boolean;
  pendingItemIds: ReadonlySet<string>;
  linkedSpendByItemId: Record<string, number>;
  storedItems: BudgetItem[];
  editingItemId: string | null;
  onCategoryCreated: (category: Category) => void;
  onToggleCleared: (itemId: string, cleared: boolean) => void;
  onStartEdit: (itemId: string) => void;
  onCancelEdit: () => void;
  onSave: (itemId: string, formData: BudgetItemFormData) => void;
  onDelete: (itemId: string, itemName: string) => void;
}) {
  const storedActualById = useMemo(() => {
    const amounts = new Map<string, number | null>();
    for (const item of storedItems) {
      amounts.set(item.id, item.actual_amount);
    }
    return amounts;
  }, [storedItems]);
  const storedPaidById = useMemo(() => {
    const flags = new Map<string, boolean>();
    for (const item of storedItems) {
      flags.set(item.id, item.paid);
    }
    return flags;
  }, [storedItems]);
  const clearedRows = rows.filter((row) => row.item.paid);
  const planningRows = rows.filter(
    (row) => !row.item.paid && classifyBudgetItem(row.item) === "category_planning",
  );
  const rowById = new Map(rows.map((row) => [row.item.id, row]));
  const budgetItems = useMemo(() => rows.map((row) => row.item), [rows]);
  const forecastRealItemIds = useMemo(
    () =>
      new Set(
        forecastView.forecastLines
          .filter((line) => line.interactionType === "real_item" && line.budgetItemId)
          .map((line) => line.budgetItemId!),
      ),
    [forecastView.forecastLines],
  );
  const [categoryReserveDialog, setCategoryReserveDialog] =
    useState<CategoryReserveAuditRow | null>(null);

  const openEditForBudgetItem = (budgetItemId: string) => {
    onStartEdit(budgetItemId);
  };

  if (rows.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-sage-200 bg-white p-8 text-center shadow-sm">
        <h2 className="text-lg font-semibold text-sage-700">No rows yet</h2>
        <p className="mt-2 text-sage-600">
          Add your first transaction for {formatMonthLabel(monthKey)}.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-sage-100 bg-white shadow-sm">
      <div className="border-b border-sage-100 px-6 py-4">
        <h2 className="text-lg font-semibold text-sage-700">Register</h2>
        <p className="mt-1 text-sm text-sage-600">
          Cleared activity updates Current Bank Balance. Forecast lines start from today&apos;s bank
          balance.
        </p>
      </div>
      <div className="ledger-scroll max-h-[min(70vh,calc(100vh-13rem))] overflow-auto sm:max-h-[calc(100vh-14rem)]">
        <table className="min-w-[960px] w-full border-separate border-spacing-0 text-left text-sm">
          <thead className="text-sage-600">
            <tr className="bg-sage-50/90">
              <th colSpan={9} className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-sage-500">
                A. Cleared activity
              </th>
            </tr>
            <tr>
              <th
                className={`${ledgerHeaderCellClassName} ${ledgerFrozenHeaderDateClassName} text-left`}
              >
                Date
              </th>
              <th
                className={`${ledgerHeaderCellClassName} ${ledgerFrozenHeaderDescClassName} text-left`}
              >
                Description
              </th>
              <th className={`${ledgerHeaderCellClassName} text-right`}>Budget</th>
              <th className={`${ledgerHeaderCellClassName} text-right`}>Actual</th>
              <th className={`${ledgerHeaderCellClassName} text-right`}>Difference</th>
              <th className={`${ledgerHeaderCellClassName} text-center`}>Cleared</th>
              <th className={`${ledgerHeaderCellClassName} text-right`}>
                Current Bank Balance
              </th>
              <th className={`${ledgerHeaderCellClassName} text-right`}> </th>
              <th className={`${ledgerHeaderCellClassName} text-right`}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {clearedRows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-6 text-center text-sage-500">
                  No cleared rows yet.
                </td>
              </tr>
            ) : (
              clearedRows.map((row, rowIndex) => (
                <LedgerTableRow
                  key={`${row.item.id}-${editingItemId === row.item.id ? "edit" : "view"}`}
                  row={row}
                  rowIndex={rowIndex}
                  balanceColumn="bank"
                  categories={categories}
                  savingsAccounts={savingsAccounts}
                  activeLoans={activeLoans}
                  isEditing={editingItemId === row.item.id}
                  isPending={isPending}
                  bankPending={pendingItemIds.has(row.item.id)}
                  storedActual={storedActualById.get(row.item.id) ?? null}
                  storedPaid={storedPaidById.get(row.item.id) ?? false}
                  includesBankCharges={Object.hasOwn(linkedSpendByItemId, row.item.id)}
                  onCategoryCreated={onCategoryCreated}
                  onToggleCleared={onToggleCleared}
                  onStartEdit={() => onStartEdit(row.item.id)}
                  onCancelEdit={onCancelEdit}
                  onSave={(formData) => onSave(row.item.id, formData)}
                  onDelete={() => onDelete(row.item.id, row.item.name)}
                />
              ))
            )}
          </tbody>
          <thead className="text-sage-600">
            <tr className="bg-sage-50/90">
              <th colSpan={9} className="px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-sage-500">
                B. Forecast from today
              </th>
            </tr>
            <tr>
              <th className={`${ledgerHeaderCellClassName} text-left`}>Date</th>
              <th className={`${ledgerHeaderCellClassName} text-left`}>Description</th>
              <th className={`${ledgerHeaderCellClassName} text-right`} colSpan={3}>
                Forecast change
              </th>
              <th className={`${ledgerHeaderCellClassName} text-center`}> </th>
              <th className={`${ledgerHeaderCellClassName} text-right`}>
                Forecast Running Balance
              </th>
              <th colSpan={2} />
            </tr>
          </thead>
          <tbody>
            <tr className="bg-white text-sage-700">
              <td className="border-b border-sage-100 px-3 py-2 text-sage-500">—</td>
              <td className="border-b border-sage-100 px-3 py-2 font-medium">
                Starting balance (current bank)
              </td>
              <td colSpan={4} className="border-b border-sage-100 px-3 py-2 text-right text-sage-500">
                —
              </td>
              <td
                className={`border-b border-sage-100 px-3 py-2 text-right font-semibold tabular-nums ${summaryValueClassName(forecastView.currentBankBalance)}`}
              >
                {formatCurrency(forecastView.currentBankBalance)}
              </td>
              <td colSpan={2} className="border-b border-sage-100" />
            </tr>
            {forecastView.forecastLines.map((line, lineIndex) => {
              const budgetItemId = line.budgetItemId;
              const sourceRow = budgetItemId ? rowById.get(budgetItemId) : undefined;
              const isEditableReal =
                line.interactionType === "real_item" && budgetItemId !== null && sourceRow;

              if (isEditableReal && editingItemId === budgetItemId) {
                return (
                  <LedgerTableRow
                    key={`forecast-edit-${line.id}`}
                    row={sourceRow}
                    rowIndex={clearedRows.length + lineIndex}
                    balanceColumn="none"
                    categories={categories}
                    savingsAccounts={savingsAccounts}
                    activeLoans={activeLoans}
                    isEditing
                    isPending={isPending}
                    bankPending={pendingItemIds.has(budgetItemId!)}
                    storedActual={storedActualById.get(budgetItemId!) ?? null}
                    storedPaid={storedPaidById.get(budgetItemId!) ?? false}
                    includesBankCharges={Object.hasOwn(linkedSpendByItemId, budgetItemId!)}
                    onCategoryCreated={onCategoryCreated}
                    onToggleCleared={onToggleCleared}
                    onStartEdit={() => openEditForBudgetItem(budgetItemId!)}
                    onCancelEdit={onCancelEdit}
                    onSave={(formData) => onSave(budgetItemId!, formData)}
                    onDelete={() => onDelete(budgetItemId!, sourceRow.item.name)}
                  />
                );
              }

              const readOnlyGenerated =
                line.interactionType === "category_reserve" ||
                line.interactionType === "spending_plan_reserve";
              const rowInteractive = forecastLineRowIsInteractive(line);
              const categoryPlanningItemId =
                line.interactionType === "category_reserve"
                  ? findCategoryPlanningBudgetItemId(budgetItems, line.category)
                  : null;
              const reserveAudit =
                line.categoryReserve ??
                resolveCategoryReserveForLine(line, forecastView.categoryReserveAudit);

              return (
                <tr
                  key={line.id}
                  className={`text-sage-700 ${
                    readOnlyGenerated ? "bg-sage-50/60" : "bg-white"
                  } ${rowInteractive ? "cursor-pointer hover:bg-sage-50/80" : ""}`}
                  tabIndex={rowInteractive ? 0 : undefined}
                  onClick={
                    rowInteractive && budgetItemId
                      ? () => openEditForBudgetItem(budgetItemId)
                      : undefined
                  }
                  onKeyDown={
                    rowInteractive && budgetItemId
                      ? (event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            openEditForBudgetItem(budgetItemId);
                          }
                        }
                      : undefined
                  }
                >
                  <td className="border-b border-sage-100 px-3 py-2 whitespace-nowrap">
                    {line.transactionDate ? formatTransactionDate(line.transactionDate) : "—"}
                  </td>
                  <td className="border-b border-sage-100 px-3 py-2 font-medium">
                    {line.label}
                    {readOnlyGenerated ? (
                      <span className="ml-2 text-xs font-normal text-sage-500">(calculated)</span>
                    ) : null}
                    {line.cycleDateRangeLabel ? (
                      <span className="mt-0.5 block text-xs font-normal text-sage-500">
                        {line.cycleDateRangeLabel}
                      </span>
                    ) : null}
                    {line.overBy !== null && line.overBy > 0 ? (
                      <span className="ml-2 text-xs font-normal text-rosie-600">
                        Over by {formatCurrency(line.overBy)}
                      </span>
                    ) : null}
                  </td>
                  <td
                    colSpan={4}
                    className={`border-b border-sage-100 px-3 py-2 text-right tabular-nums font-medium ${
                      line.forecastDelta > 0
                        ? "text-sage-700"
                        : line.forecastDelta < 0
                          ? "text-rosie-600"
                          : "text-sage-400"
                    }`}
                  >
                    {line.forecastDelta === 0
                      ? "—"
                      : `${line.forecastDelta > 0 ? "+" : ""}${formatCurrency(line.forecastDelta)}`}
                  </td>
                  <td className="border-b border-sage-100 px-3 py-2" />
                  <td
                    className={`border-b border-sage-100 px-3 py-2 text-right font-semibold tabular-nums ${summaryValueClassName(line.forecastRunningBalance)}`}
                  >
                    {formatCurrency(line.forecastRunningBalance)}
                  </td>
                  <td colSpan={2} className="border-b border-sage-100 px-3 py-2">
                    <ForecastRegisterLineActions
                      line={line}
                      isPending={isPending}
                      categoryPlanningItemId={categoryPlanningItemId}
                      onEditBudgetItem={openEditForBudgetItem}
                      onViewCategoryBreakdown={() => {
                        if (reserveAudit) {
                          setCategoryReserveDialog(reserveAudit);
                        }
                      }}
                      secondaryButtonClassName={secondaryButtonClassName}
                    />
                  </td>
                </tr>
              );
            })}
            {planningRows.map((row, rowIndex) => {
              if (
                editingItemId === row.item.id &&
                forecastRealItemIds.has(row.item.id)
              ) {
                return null;
              }

              return (
              <LedgerTableRow
                key={`plan-${row.item.id}`}
                row={row}
                rowIndex={clearedRows.length + rowIndex}
                balanceColumn="none"
                categories={categories}
                savingsAccounts={savingsAccounts}
                activeLoans={activeLoans}
                isEditing={editingItemId === row.item.id}
                isPending={isPending}
                bankPending={pendingItemIds.has(row.item.id)}
                storedActual={storedActualById.get(row.item.id) ?? null}
                storedPaid={storedPaidById.get(row.item.id) ?? false}
                includesBankCharges={Object.hasOwn(linkedSpendByItemId, row.item.id)}
                onCategoryCreated={onCategoryCreated}
                onToggleCleared={onToggleCleared}
                onStartEdit={() => onStartEdit(row.item.id)}
                onCancelEdit={onCancelEdit}
                onSave={(formData) => onSave(row.item.id, formData)}
                onDelete={() => onDelete(row.item.id, row.item.name)}
              />
              );
            })}
          </tbody>
          <tfoot className="border-t border-sage-200 bg-sage-50/80 text-sm">
            <tr>
              <td
                colSpan={6}
                className="px-4 py-2 text-right text-xs font-semibold uppercase tracking-wide text-sage-600"
              >
                Forecast Ending Balance
              </td>
              <td
                className={`px-4 py-2 text-right text-base font-bold tabular-nums ${summaryValueClassName(forecastEndingBalance)}`}
              >
                {formatCurrency(forecastEndingBalance)}
              </td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>
      <ForecastCategoryReserveDialog
        audit={categoryReserveDialog}
        onClose={() => setCategoryReserveDialog(null)}
        onEditCategoryBudget={openEditForBudgetItem}
        categoryPlanningItemId={
          categoryReserveDialog
            ? findCategoryPlanningBudgetItemId(budgetItems, categoryReserveDialog.category)
            : null
        }
        secondaryButtonClassName={secondaryButtonClassName}
      />
    </section>
  );
}

function LedgerTableRow({
  row,
  rowIndex,
  balanceColumn = "both",
  categories,
  savingsAccounts,
  activeLoans,
  isEditing,
  isPending,
  bankPending,
  storedActual,
  storedPaid,
  includesBankCharges,
  onCategoryCreated,
  onToggleCleared,
  onStartEdit,
  onCancelEdit,
  onSave,
  onDelete,
}: {
  row: LedgerRow;
  rowIndex: number;
  balanceColumn?: "bank" | "both" | "none";
  categories: Category[];
  savingsAccounts: SavingsAccount[];
  activeLoans: Loan[];
  isEditing: boolean;
  isPending: boolean;
  bankPending: boolean;
  storedActual: number | null;
  storedPaid: boolean;
  includesBankCharges: boolean;
  onCategoryCreated: (category: Category) => void;
  onToggleCleared: (itemId: string, cleared: boolean) => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSave: (formData: BudgetItemFormData) => void;
  onDelete: () => void;
}) {
  const { item, difference, isFavorable, projectedRunningBalance, actualRunningBalance, isHighlighted } = row;
  const surfaces = getLedgerRowSurfaceClasses(rowIndex, isHighlighted, isEditing);

  const [form, setForm] = useState<ItemFormState>({
    name: item.name,
    category: item.category,
    budgetAmount: String(item.budget_amount),
    actualAmount:
      storedActual !== null && storedActual !== undefined ? String(storedActual) : "",
    type: item.type,
    cleared: storedPaid,
    transactionDate: normalizeTransactionDate(item.transaction_date),
    savingsAccountId: item.savings_account_id ?? "",
    savingsDirection:
      normalizeSavingsDirection(item.savings_direction) ?? "to_savings",
    loanId: item.loan_id ?? "",
    loanPaymentType: (item.loan_payment_type ?? "regular_payment") as LoanPaymentType,
    principalOverride:
      item.principal_override !== null && item.principal_override !== undefined
        ? String(item.principal_override)
        : "",
    interestOverride:
      item.interest_override !== null && item.interest_override !== undefined
        ? String(item.interest_override)
        : "",
    extraPrincipalAmount: String(item.extra_principal_amount ?? 0),
  });

  if (isEditing) {
    return (
      <tr className={surfaces.row}>
        <td colSpan={9} className="border-b border-sage-100 px-4 py-5">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onSave({
                name: form.name,
                category: form.category,
                type: form.type,
                budget_amount: parseBudgetAmountInput(form.budgetAmount),
                actual_amount: form.actualAmount ? Number(form.actualAmount) : null,
                paid: form.cleared,
                transaction_date: form.transactionDate || null,
                savings_account_id:
                  form.type === "savings" ? form.savingsAccountId || null : null,
                savings_direction:
                  form.type === "savings" ? form.savingsDirection : null,
                loan_id: form.loanId || null,
                loan_payment_type: form.loanId ? form.loanPaymentType : null,
                principal_override:
                  form.loanId && form.loanPaymentType === "manual_split"
                    ? Number(form.principalOverride)
                    : null,
                interest_override:
                  form.loanId && form.loanPaymentType === "manual_split"
                    ? Number(form.interestOverride)
                    : null,
                extra_principal_amount: form.loanId
                  ? Number(form.extraPrincipalAmount || 0)
                  : 0,
              });
            }}
          >
            {includesBankCharges ? (
              <p className="mb-3 text-sm text-sage-600">
                Bank charges are added on top of the amount you type here. Leave it blank to count only the
                bank charges.
              </p>
            ) : null}
            <ItemFormFields
              idPrefix={`edit-${item.id}`}
              form={form}
              categories={categories}
              savingsAccounts={savingsAccounts}
              activeLoans={activeLoans}
              isPending={isPending}
              onCategoryCreated={onCategoryCreated}
              onChange={(updates) => setForm((current) => ({ ...current, ...updates }))}
            />
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={isPending}
                className="rounded-full bg-rosie-500 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isPending ? "Saving..." : "Save"}
              </button>
              <button type="button" disabled={isPending} onClick={onCancelEdit} className={secondaryButtonClassName}>
                Cancel
              </button>
              <button type="button" disabled={isPending} onClick={onDelete} className={dangerButtonClassName}>
                Delete
              </button>
            </div>
          </form>
        </td>
      </tr>
    );
  }

  return (
    <tr
      className={`group text-sage-700 transition-colors hover:bg-sage-50/80 ${surfaces.row}`}
    >
      <td
        className={`border-b border-sage-100 px-3 py-3 whitespace-nowrap md:sticky md:left-0 md:z-20 md:min-w-[var(--ledger-date-col-width)] md:w-[var(--ledger-date-col-width)] ${surfaces.stickyCell} group-hover:bg-sage-50/80`}
      >
        {formatTransactionDate(item.transaction_date)}
      </td>
      <td
        className={`border-b border-sage-100 px-3 py-3 font-medium md:sticky md:left-[var(--ledger-date-col-width)] md:z-20 md:min-w-[var(--ledger-desc-col-width)] md:max-w-[var(--ledger-desc-col-width)] md:shadow-[4px_0_8px_-4px_rgba(79,107,69,0.18)] ${surfaces.stickyCell} group-hover:bg-sage-50/80`}
      >
        {item.name}
        {bankPending ? (
          <span className="ml-2 inline-flex rounded-full bg-cream px-2 py-0.5 align-middle text-[11px] font-semibold text-sage-600 ring-1 ring-sage-200">
            Pending
          </span>
        ) : null}
        {isIncompleteSavingsItem(item) && (
          <p className="mt-1 text-xs font-normal text-rosie-600">
            Missing savings account or transfer direction. Edit this row to link
            it to a savings account so it appears on the Savings page.
          </p>
        )}
      </td>
      <td className="border-b border-sage-100 px-3 py-3 text-right">
        {formatCurrency(Number(item.budget_amount))}
      </td>
      <td className="border-b border-sage-100 px-3 py-3 text-right text-sage-600">
        {item.actual_amount !== null && item.actual_amount !== undefined
          ? formatCurrency(Number(item.actual_amount))
          : "—"}
        {includesBankCharges ? (
          <p className="text-xs font-normal text-sage-500">Includes bank charges</p>
        ) : null}
      </td>
      <td
        className={`border-b border-sage-100 px-3 py-3 text-right font-medium ${
          difference === null
            ? "text-sage-400"
            : isFavorable
              ? "text-sage-600"
              : "text-rosie-600"
        }`}
      >
        {difference === null ? "—" : formatCurrency(difference)}
      </td>
      <td className="border-b border-sage-100 px-3 py-3 text-center">
        <input
          type="checkbox"
          checked={item.paid}
          disabled={isPending}
          onChange={(event) => onToggleCleared(item.id, event.target.checked)}
          className="h-4 w-4 rounded border-sage-300 text-rosie-500 focus:ring-rosie-400"
          aria-label={`Mark ${item.name} as cleared`}
        />
      </td>
      {balanceColumn === "none" ? (
        <>
          <td colSpan={2} className="border-b border-sage-100 px-3 py-2 text-xs text-sage-500">
            Category plan (reserve in forecast)
          </td>
        </>
      ) : (
        <>
          <td
            className={`border-b border-sage-100 px-3 py-3 text-right font-semibold ${
              actualRunningBalance < 0 ? "text-rosie-600" : "text-sage-700"
            }`}
          >
            {formatCurrency(actualRunningBalance)}
          </td>
          {balanceColumn === "both" ? (
            <td
              className={`border-b border-sage-100 px-3 py-3 text-right font-semibold ${
                projectedRunningBalance < 0 ? "text-rosie-600" : "text-sage-700"
              }`}
            >
              {formatCurrency(projectedRunningBalance)}
            </td>
          ) : (
            <td className="border-b border-sage-100 px-3 py-3" />
          )}
        </>
      )}
      <td className="border-b border-sage-100 px-3 py-3">
        <div className="flex justify-end gap-2">
          <button type="button" disabled={isPending} onClick={onStartEdit} className={secondaryButtonClassName}>
            Edit
          </button>
          <button type="button" disabled={isPending} onClick={onDelete} className={dangerButtonClassName}>
            Delete
          </button>
        </div>
      </td>
    </tr>
  );
}
