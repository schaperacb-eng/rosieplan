"use client";

import CategorySelect from "@/components/category-select";
import CollapsibleSection from "@/components/collapsible-section";
import {
  budgetInputClassName,
  budgetItemTypes,
  createEmptyItemFormState,
  type ItemFormState,
} from "@/lib/budget/item-form";
import { parseBudgetAmountInput } from "@/lib/budget/utils";
import { loanPaymentTypeOptions } from "@/lib/loans/utils";
import { savingsDirectionOptions } from "@/lib/savings/utils";
import type { BudgetItemFormData, BudgetItemType } from "@/lib/types/budget";
import type { Category } from "@/lib/types/category";
import type { Loan, LoanPaymentType } from "@/lib/types/loan";
import type { SavingsAccount, SavingsDirection } from "@/lib/types/savings";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 disabled:cursor-not-allowed disabled:opacity-60";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50 disabled:cursor-not-allowed disabled:opacity-60";

type AddBudgetRowCardProps = {
  categories: Category[];
  savingsAccounts: SavingsAccount[];
  activeLoans: Loan[];
  onCategoryCreated: (category: Category) => void;
  onAdd: (formData: BudgetItemFormData) => Promise<{ error?: string }>;
};

export function buildBudgetItemFormData(form: ItemFormState): BudgetItemFormData {
  return {
    name: form.name,
    category: form.category,
    type: form.type,
    budget_amount: parseBudgetAmountInput(form.budgetAmount),
    actual_amount: form.actualAmount ? Number(form.actualAmount) : null,
    paid: form.cleared,
    transaction_date: form.transactionDate || null,
    savings_account_id: form.type === "savings" ? form.savingsAccountId || null : null,
    savings_direction: form.type === "savings" ? form.savingsDirection : null,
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
    extra_principal_amount: form.loanId ? Number(form.extraPrincipalAmount || 0) : 0,
  };
}

export default function AddBudgetRowCard({
  categories,
  savingsAccounts,
  activeLoans,
  onCategoryCreated,
  onAdd,
}: AddBudgetRowCardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState(createEmptyItemFormState);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLocalError(null);

    startTransition(async () => {
      const result = await onAdd(buildBudgetItemFormData(form));
      if (result.error) {
        setLocalError(result.error);
        return;
      }

      setForm(createEmptyItemFormState());
      setIsOpen(false);
      router.refresh();
    });
  };

  const handleClear = () => {
    setForm(createEmptyItemFormState());
    setLocalError(null);
  };

  return (
    <CollapsibleSection
      title="Add Row"
      defaultOpen={false}
      open={isOpen}
      onOpenChange={setIsOpen}
      headerContent={(open) => (
        <span className="text-lg font-semibold text-sage-700">
          {open ? "− Close Add Row" : "+ Add Row"}
        </span>
      )}
      contentClassName="border-t border-sage-100 px-6 pb-6 pt-4 sm:px-8 sm:pb-8"
    >
      <form onSubmit={handleSubmit}>
        {localError && (
          <p className="mb-4 rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-600">
            {localError}
          </p>
        )}
        <ItemFormFields
          idPrefix="add"
          form={form}
          categories={categories}
          savingsAccounts={savingsAccounts}
          activeLoans={activeLoans}
          isPending={isPending}
          onCategoryCreated={onCategoryCreated}
          onChange={(updates) => setForm((current) => ({ ...current, ...updates }))}
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="submit" disabled={isPending} className={primaryButtonClassName}>
            {isPending ? "Adding..." : "Add row"}
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={handleClear}
            className={secondaryButtonClassName}
          >
            Clear
          </button>
        </div>
      </form>
    </CollapsibleSection>
  );
}

function ItemFormFields({
  idPrefix,
  form,
  categories,
  savingsAccounts,
  activeLoans,
  isPending,
  onCategoryCreated,
  onChange,
}: {
  idPrefix: string;
  form: ItemFormState;
  categories: Category[];
  savingsAccounts: SavingsAccount[];
  activeLoans: Loan[];
  isPending: boolean;
  onCategoryCreated: (category: Category) => void;
  onChange: (updates: Partial<ItemFormState>) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div>
        <label htmlFor={`${idPrefix}-date`} className="block text-sm font-medium text-sage-700">
          Date
        </label>
        <input
          id={`${idPrefix}-date`}
          type="date"
          value={form.transactionDate}
          onChange={(event) => onChange({ transactionDate: event.target.value })}
          className={budgetInputClassName}
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-name`} className="block text-sm font-medium text-sage-700">
          Description
        </label>
        <input
          id={`${idPrefix}-name`}
          required
          value={form.name}
          onChange={(event) => onChange({ name: event.target.value })}
          className={budgetInputClassName}
        />
      </div>
      <CategorySelect
        id={`${idPrefix}-category`}
        value={form.category}
        itemType={form.type}
        categories={categories}
        disabled={isPending}
        onChange={(category) => onChange({ category })}
        onCategoryCreated={onCategoryCreated}
      />
      <div>
        <label htmlFor={`${idPrefix}-type`} className="block text-sm font-medium text-sage-700">
          Type
        </label>
        <select
          id={`${idPrefix}-type`}
          value={form.type}
          onChange={(event) => onChange({ type: event.target.value as BudgetItemType })}
          className={budgetInputClassName}
        >
          {budgetItemTypes.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-budget`} className="block text-sm font-medium text-sage-700">
          Budget
        </label>
        <input
          id={`${idPrefix}-budget`}
          type="number"
          min="0"
          step="0.01"
          required
          value={form.budgetAmount}
          onChange={(event) => onChange({ budgetAmount: event.target.value })}
          className={budgetInputClassName}
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-actual`} className="block text-sm font-medium text-sage-700">
          Actual
        </label>
        <input
          id={`${idPrefix}-actual`}
          type="number"
          min="0"
          step="0.01"
          value={form.actualAmount}
          onChange={(event) => onChange({ actualAmount: event.target.value })}
          className={budgetInputClassName}
          placeholder="Optional"
        />
      </div>
      <label className="flex items-center gap-2 self-end text-sm text-sage-700">
        <input
          type="checkbox"
          checked={form.cleared}
          onChange={(event) => onChange({ cleared: event.target.checked })}
          className="h-4 w-4 rounded border-sage-300 text-rosie-500 focus:ring-rosie-400"
        />
        Cleared
      </label>
      {form.type === "savings" && (
        <div className="sm:col-span-2 lg:col-span-3 rounded-2xl border border-sage-100 bg-cream/60 p-4">
          <p className="text-sm font-semibold text-sage-700">Savings transfer</p>
          {(!form.savingsAccountId || !form.savingsDirection) && (
            <p className="mt-2 text-xs text-rosie-600">
              Savings transfers require both a savings account and a transfer direction before
              they can appear on the Savings page.
            </p>
          )}
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor={`${idPrefix}-savings-account`}
                className="block text-sm font-medium text-sage-700"
              >
                Savings account
              </label>
              <select
                id={`${idPrefix}-savings-account`}
                required
                value={form.savingsAccountId}
                onChange={(event) => onChange({ savingsAccountId: event.target.value })}
                className={budgetInputClassName}
              >
                <option value="">Select an account</option>
                {savingsAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
              {savingsAccounts.length === 0 && (
                <p className="mt-2 text-xs text-sage-600">
                  Add a savings account on the Savings page before recording transfers.
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-savings-direction`}
                className="block text-sm font-medium text-sage-700"
              >
                Direction
              </label>
              <select
                id={`${idPrefix}-savings-direction`}
                required
                value={form.savingsDirection}
                onChange={(event) =>
                  onChange({
                    savingsDirection: event.target.value as SavingsDirection,
                  })
                }
                className={budgetInputClassName}
              >
                {savingsDirectionOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}
      <div className="sm:col-span-2 lg:col-span-3 rounded-2xl border border-sage-100 bg-cream/60 p-4">
        <p className="text-sm font-semibold text-sage-700">Debt payment (optional)</p>
        <p className="mt-1 text-xs text-sage-600">
          Link a cleared payment to a debt account. Only the principal portion reduces the
          balance.
        </p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${idPrefix}-loan`} className="block text-sm font-medium text-sage-700">
              Debt Account
            </label>
            <select
              id={`${idPrefix}-loan`}
              value={form.loanId}
              onChange={(event) => onChange({ loanId: event.target.value })}
              className={budgetInputClassName}
            >
              <option value="">None</option>
              {activeLoans.map((loan) => (
                <option key={loan.id} value={loan.id}>
                  {loan.name}
                </option>
              ))}
            </select>
          </div>
          {form.loanId && (
            <div>
              <label
                htmlFor={`${idPrefix}-loan-payment-type`}
                className="block text-sm font-medium text-sage-700"
              >
                Debt Payment Type
              </label>
              <select
                id={`${idPrefix}-loan-payment-type`}
                required
                value={form.loanPaymentType}
                onChange={(event) =>
                  onChange({
                    loanPaymentType: event.target.value as LoanPaymentType,
                  })
                }
                className={budgetInputClassName}
              >
                {loanPaymentTypeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-sage-600">
                {
                  loanPaymentTypeOptions.find(
                    (option) => option.value === form.loanPaymentType,
                  )?.description
                }
              </p>
            </div>
          )}
          {form.loanId && form.loanPaymentType === "manual_split" && (
            <>
              <div>
                <label className="block text-sm font-medium text-sage-700">Principal</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={form.principalOverride}
                  onChange={(event) => onChange({ principalOverride: event.target.value })}
                  className={budgetInputClassName}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-sage-700">Interest</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={form.interestOverride}
                  onChange={(event) => onChange({ interestOverride: event.target.value })}
                  className={budgetInputClassName}
                />
              </div>
            </>
          )}
          {form.loanId && (
            <div>
              <label className="block text-sm font-medium text-sage-700">Extra Principal</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.extraPrincipalAmount}
                onChange={(event) => onChange({ extraPrincipalAmount: event.target.value })}
                className={budgetInputClassName}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export { ItemFormFields };
