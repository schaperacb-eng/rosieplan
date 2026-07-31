"use client";

import type { DebtType, Loan, LoanFormData, PaymentFrequency } from "@/lib/types/loan";
import {
  debtTypeOptions,
  isRevolvingDebtType,
  paymentFrequencyOptions,
} from "@/lib/loans/utils";
import { useMemo, useState } from "react";

const inputClassName =
  "mt-1.5 w-full rounded-xl border border-sage-200 bg-cream px-4 py-2.5 text-sage-700 outline-none transition-colors focus:border-rosie-400 focus:ring-2 focus:ring-rosie-100";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50 disabled:cursor-not-allowed disabled:opacity-60";

const dangerButtonClassName =
  "rounded-full border border-rosie-200 bg-white px-4 py-2 text-sm font-medium text-rosie-600 transition-colors hover:bg-rosie-50 disabled:cursor-not-allowed disabled:opacity-60";

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 disabled:cursor-not-allowed disabled:opacity-60";

type DebtFormModalProps = {
  mode: "add" | "edit";
  loan: Loan | null;
  isPending: boolean;
  onClose: () => void;
  onSubmit: (formData: LoanFormData) => void;
  onArchive?: () => void;
  onDelete?: () => void;
};

export default function DebtFormModal({
  mode,
  loan,
  isPending,
  onClose,
  onSubmit,
  onArchive,
  onDelete,
}: DebtFormModalProps) {
  const initial = useMemo(
    () => ({
      name: loan?.name ?? "",
      lender: loan?.lender ?? "",
      debt_type: (loan?.debt_type ?? "other") as DebtType,
      original_balance: loan ? String(loan.original_balance) : "",
      current_balance: loan ? String(loan.current_balance) : "",
      annual_interest_rate: loan ? String(loan.annual_interest_rate) : "",
      regular_payment: loan ? String(loan.regular_payment) : "",
      payment_frequency: (loan?.payment_frequency ?? "monthly") as PaymentFrequency,
      start_date: loan?.start_date ?? "",
      first_payment_date: loan?.first_payment_date ?? loan?.next_payment_date ?? "",
      term_months: loan?.term_months ? String(loan.term_months) : "",
      due_day: loan?.due_day ? String(loan.due_day) : "",
      notes: loan?.notes ?? "",
    }),
    [loan],
  );

  const [form, setForm] = useState(initial);
  const [balanceCorrectionNotice, setBalanceCorrectionNotice] = useState(false);
  const isRevolving = isRevolvingDebtType(form.debt_type);

  const buildFormData = (): LoanFormData => ({
    name: form.name,
    lender: form.lender.trim() || null,
    debt_type: form.debt_type,
    original_balance: Number(form.original_balance),
    current_balance: Number(form.current_balance),
    annual_interest_rate: Number(form.annual_interest_rate),
    regular_payment: Number(form.regular_payment),
    payment_frequency: form.payment_frequency,
    start_date: form.start_date || null,
    first_payment_date: form.first_payment_date || null,
    term_months: form.term_months ? Number(form.term_months) : null,
    due_day: form.due_day ? Number(form.due_day) : null,
    notes: form.notes.trim() || null,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-sage-900/40 px-4 py-8">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-sage-100 bg-white p-6 shadow-xl">
        <h2 className="text-xl font-semibold text-sage-700">
          {mode === "add" ? "Add Debt" : "Edit Debt"}
        </h2>
        <p className="mt-2 text-sm text-sage-600">
          Track installment loans, credit cards, and other balances. Current balance is
          what you owe today; original balance is the starting amount when the debt began.
        </p>

        <form
          className="mt-5 grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(buildFormData());
          }}
        >
          <Field label="Debt Name" className="sm:col-span-2">
            <input
              required
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              className={inputClassName}
            />
          </Field>
          <Field label="Lender">
            <input
              value={form.lender}
              onChange={(event) => setForm({ ...form, lender: event.target.value })}
              className={inputClassName}
            />
          </Field>
          <Field label="Debt Type">
            <select
              required
              value={form.debt_type}
              onChange={(event) =>
                setForm({ ...form, debt_type: event.target.value as DebtType })
              }
              className={inputClassName}
            >
              {debtTypeOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
          {isRevolving && (
            <p className="sm:col-span-2 rounded-xl bg-cream px-4 py-3 text-sm text-sage-600">
              For revolving debt, focus on the current balance and interest rate. Regular
              payment can reflect a minimum payment or planned monthly amount.
            </p>
          )}
          <Field label="Original Balance">
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={form.original_balance}
              onChange={(event) =>
                setForm({ ...form, original_balance: event.target.value })
              }
              className={inputClassName}
            />
          </Field>
          <Field label="Current Balance">
            <input
              name="current_balance"
              type="number"
              min="0"
              step="0.01"
              required
              value={form.current_balance}
              onChange={(event) => {
                setForm({ ...form, current_balance: event.target.value });
                if (mode === "edit") {
                  setBalanceCorrectionNotice(true);
                }
              }}
              className={inputClassName}
            />
          </Field>
          <Field label="Annual Interest Rate (%)">
            <input
              type="number"
              min="0"
              step="0.001"
              required
              value={form.annual_interest_rate}
              onChange={(event) =>
                setForm({ ...form, annual_interest_rate: event.target.value })
              }
              className={inputClassName}
            />
          </Field>
          <Field label="Regular Payment">
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={form.regular_payment}
              onChange={(event) =>
                setForm({ ...form, regular_payment: event.target.value })
              }
              className={inputClassName}
            />
          </Field>
          <Field label="Payment Frequency">
            <select
              value={form.payment_frequency}
              onChange={(event) =>
                setForm({
                  ...form,
                  payment_frequency: event.target.value as PaymentFrequency,
                })
              }
              className={inputClassName}
            >
              {paymentFrequencyOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Due Day">
            <input
              type="number"
              min="1"
              max="31"
              value={form.due_day}
              onChange={(event) => setForm({ ...form, due_day: event.target.value })}
              className={inputClassName}
            />
          </Field>
          <Field label="Start Date">
            <input
              type="date"
              value={form.start_date}
              onChange={(event) => setForm({ ...form, start_date: event.target.value })}
              className={inputClassName}
            />
          </Field>
          <Field label="First Payment Date">
            <input
              type="date"
              value={form.first_payment_date}
              onChange={(event) =>
                setForm({ ...form, first_payment_date: event.target.value })
              }
              className={inputClassName}
            />
          </Field>
          <Field label="Term (months)">
            <input
              type="number"
              min="0"
              value={form.term_months}
              onChange={(event) => setForm({ ...form, term_months: event.target.value })}
              className={inputClassName}
            />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <textarea
              rows={3}
              value={form.notes}
              onChange={(event) => setForm({ ...form, notes: event.target.value })}
              className={inputClassName}
            />
          </Field>

          {mode === "edit" && balanceCorrectionNotice && (
            <p className="sm:col-span-2 rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-700">
              Changing the current balance updates the RosiePlan baseline for this debt.
              Payment history in RosiePlan is not rewritten.
            </p>
          )}

          <div className="sm:col-span-2 flex flex-wrap justify-between gap-2 pt-2">
            <div className="flex flex-wrap gap-2">
              {onArchive && (
                <button type="button" disabled={isPending} onClick={onArchive} className={secondaryButtonClassName}>
                  Archive
                </button>
              )}
              {onDelete && (
                <button type="button" disabled={isPending} onClick={onDelete} className={dangerButtonClassName}>
                  Delete
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={onClose} className={secondaryButtonClassName}>
                Cancel
              </button>
              <button type="submit" disabled={isPending} className={primaryButtonClassName}>
                {isPending ? "Saving..." : mode === "add" ? "Add Debt" : "Save Changes"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="block text-sm font-medium text-sage-700">{label}</label>
      {children}
    </div>
  );
}
