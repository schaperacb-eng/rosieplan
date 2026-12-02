"use client";

import { reviewTransactions, type ReviewRequest } from "@/app/dashboard/transactions/actions";
import { amountToneClass, displayTransactionAmount, formatMoney, formatTransactionDate } from "@/lib/plaid/display";
import { merchantLabel, monthKeyFromTransactionDate } from "@/lib/plaid/review";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

const buttonClass =
  "rounded-full border border-sage-200 bg-white px-3 py-2 text-sm font-medium text-sage-700 hover:bg-sage-50 disabled:opacity-60";
const primaryClass =
  "rounded-full bg-rosie-500 px-3 py-2 text-sm font-semibold text-white hover:bg-rosie-600 disabled:opacity-60";
const selectClass =
  "mt-1.5 w-full rounded-xl border border-sage-200 bg-cream px-3 py-2.5 text-sm text-sage-700 outline-none focus:border-rosie-400";

export type ReviewInboxItem = {
  id: string;
  merchantName: string | null;
  description: string;
  date: string;
  accountName: string;
  storedAmount: number;
  currencyCode: string;
  pending: boolean;
  suggestion: string | null;
  autoAssigned: boolean;
  reviewStatus: string;
  categoryId: string | null;
  categoryName: string | null;
  appliedLineId: string | null;
};

export type ReviewCategory = {
  id: string;
  name: string;
  categoryType: "income" | "expense" | "both";
};

export type ReviewPlannedLine = {
  id: string;
  name: string;
  category: string;
  month: string;
  actualAmount: number | null;
  type: string;
  loanId?: string | null;
};

export type ManualActual = {
  month: string;
  category: string;
  amount: number;
};

type ReviewInboxProps = {
  mode: "inbox" | "assigned";
  items: ReviewInboxItem[];
  categories: ReviewCategory[];
  plannedLines: ReviewPlannedLine[];
  manualActuals: ManualActual[];
};

export default function ReviewInbox({
  mode,
  items,
  categories,
  plannedLines,
  manualActuals,
}: ReviewInboxProps) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [categoryById, setCategoryById] = useState<Record<string, string>>({});
  const [applyLineById, setApplyLineById] = useState<Record<string, string>>({});
  const [lineById, setLineById] = useState<Record<string, string>>({});
  const [replaceById, setReplaceById] = useState<Record<string, boolean>>({});
  const [ruleById, setRuleById] = useState<Record<string, boolean>>({});
  const [bulkCategory, setBulkCategory] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const expenseCategories = categories.filter((category) => category.categoryType !== "income");
  const incomeCategories = categories.filter((category) => category.categoryType !== "expense");

  const manualLookup = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of manualActuals) {
      map.set(`${entry.month}:${entry.category}`, entry.amount);
    }
    return map;
  }, [manualActuals]);

  const run = async (request: ReviewRequest) => {
    setPending(true);
    setError(null);
    const result = await reviewTransactions(request);
    setPending(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setSelected([]);
    router.refresh();
  };

  const toggle = (id: string) => {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  return (
    <div className="space-y-4 pb-28">
      {error ? (
        <p className="rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-600" role="alert">
          {error}
        </p>
      ) : null}

      {items.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-sage-200 bg-white p-8 text-center shadow-sm">
          <h2 className="text-lg font-semibold text-sage-700">
            {mode === "inbox" ? "Nothing to review" : "No assigned transactions"}
          </h2>
          <p className="mt-2 text-sage-600">
            {mode === "inbox"
              ? "New bank transactions show up here until you give them a category, ignore them, or mark a transfer."
              : "Assigned and rule-filled transactions stay editable here."}
          </p>
        </section>
      ) : (
        <ul className="space-y-4">
          {items.map((item) => {
            const shown = displayTransactionAmount(item.storedAmount);
            const label = merchantLabel(item.merchantName, item.description);
            const month = monthKeyFromTransactionDate(item.date);
            const categoryId = categoryById[item.id] ?? item.categoryId ?? "";
            const category = categories.find((entry) => entry.id === categoryId);
            const manual = category
              ? manualLookup.get(`${month}:${category.name}`)
              : undefined;
            const lines = plannedLines.filter((line) => line.month === month);
            const applyLineId =
              applyLineById[item.id] !== undefined ? applyLineById[item.id] : (item.appliedLineId ?? "");
            const applyChoices = lines.filter((line) => {
              if (line.type === "savings" || line.loanId) {
                return false;
              }
              if (category && line.category !== category.name) {
                return false;
              }
              return true;
            });
            const applyLine = applyChoices.find((line) => line.id === applyLineId) ?? null;
            return (
              <li key={item.id} className="rounded-2xl border border-sage-100 bg-white p-4 shadow-sm sm:p-5">
                <div className="flex items-start gap-3">
                  {mode === "inbox" ? (
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 accent-rosie-500"
                      checked={selected.includes(item.id)}
                      onChange={() => toggle(item.id)}
                      aria-label={`Select ${label}`}
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <p className="break-words font-medium text-sage-700">{label}</p>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-sage-600">
                          <span>
                            {formatTransactionDate(item.date)} · {item.accountName}
                          </span>
                          {item.pending ? (
                            <span className="rounded-full bg-cream px-2 py-0.5 text-[11px] font-semibold text-sage-600 ring-1 ring-sage-200">
                              Pending
                            </span>
                          ) : null}
                        </p>
                      </div>
                      <p className={`shrink-0 text-base ${amountToneClass(shown)}`}>
                        {formatMoney(shown, item.currencyCode)}
                      </p>
                    </div>
                    {item.suggestion ? (
                      <p className="mt-2 text-sm text-sage-600">Plaid suggests {item.suggestion}. That is only a hint.</p>
                    ) : null}
                    {item.autoAssigned ? (
                      <p className="mt-2 text-sm text-sage-700">Filled by your merchant rule. You can change it.</p>
                    ) : null}
                    {item.categoryName ? (
                      <p className="mt-1 text-sm text-sage-600">Current category: {item.categoryName}</p>
                    ) : null}
                    <label className="mt-3 block text-sm font-medium text-sage-600">
                      Category
                      <select
                        className={selectClass}
                        value={categoryId}
                        onChange={(event) =>
                          setCategoryById((current) => ({ ...current, [item.id]: event.target.value }))
                        }
                      >
                        <option value="">Choose a category</option>
                        <optgroup label="Spending">
                          {expenseCategories.map((entry) => (
                            <option key={`spend-${entry.id}`} value={entry.id}>
                              {entry.name}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Income">
                          {incomeCategories.map((entry) => (
                            <option key={`income-${entry.id}`} value={entry.id}>
                              {entry.name}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </label>
                    {!applyLine && manual != null && manual > 0 ? (
                      <p className="mt-2 text-sm text-rosie-600">
                        This category already has {formatMoney(manual)} entered by hand this month. Assigning
                        adds the bank amount as its own actual. Match a planned line if that hand entry is this
                        purchase.
                      </p>
                    ) : null}
                    <label className="mt-3 block text-sm font-medium text-sage-600">
                      Apply to a planned line
                      <select
                        className={selectClass}
                        value={applyChoices.some((line) => line.id === applyLineId) ? applyLineId : ""}
                        onChange={(event) =>
                          setApplyLineById((current) => ({ ...current, [item.id]: event.target.value }))
                        }
                      >
                        <option value="">None — its own budget line</option>
                        {applyChoices.map((line) => (
                          <option key={line.id} value={line.id}>
                            {line.name} · {line.category}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="mt-1 text-sm text-sage-600">
                      Leave this as none to keep a separate budget line. Several charges can add up on one
                      planned line, on top of an amount you already typed.
                    </p>
                    {applyLine && applyLine.actualAmount != null && applyLine.actualAmount !== 0 ? (
                      <p className="mt-2 text-sm text-rosie-600">
                        This adds onto the {formatMoney(applyLine.actualAmount)} already typed on {applyLine.name}.
                        It does not replace that amount.
                      </p>
                    ) : null}
                    <label className="mt-3 flex items-start gap-2 text-sm text-sage-700">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 accent-rosie-500"
                        checked={Boolean(ruleById[item.id])}
                        onChange={(event) =>
                          setRuleById((current) => ({ ...current, [item.id]: event.target.checked }))
                        }
                      />
                      <span>Always do this for {label}</span>
                    </label>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={primaryClass}
                        disabled={pending || (!categoryId && !applyChoices.some((line) => line.id === applyLineId))}
                        onClick={() =>
                          run({
                            ids: [item.id],
                            action: "category",
                            categoryId: categoryId || undefined,
                            plannedBudgetItemId: applyChoices.some((line) => line.id === applyLineId)
                              ? applyLineId
                              : null,
                            saveRule: Boolean(ruleById[item.id]),
                          })
                        }
                      >
                        Assign
                      </button>
                      <button
                        type="button"
                        className={buttonClass}
                        disabled={pending}
                        onClick={() =>
                          run({
                            ids: [item.id],
                            action: "exclude",
                            saveRule: Boolean(ruleById[item.id]),
                          })
                        }
                      >
                        Ignore
                      </button>
                      <button
                        type="button"
                        className={buttonClass}
                        disabled={pending}
                        onClick={() =>
                          run({
                            ids: [item.id],
                            action: "transfer",
                            saveRule: Boolean(ruleById[item.id]),
                          })
                        }
                      >
                        Transfer
                      </button>
                    </div>
                    {!item.pending && lines.length > 0 ? (
                      <div className="mt-3">
                        <label className="block text-sm font-medium text-sage-600">
                          Or match a planned line
                          <select
                            className={selectClass}
                            value={lineById[item.id] ?? ""}
                            onChange={(event) =>
                              setLineById((current) => ({ ...current, [item.id]: event.target.value }))
                            }
                          >
                            <option value="">Choose a line</option>
                            {lines.map((line) => (
                              <option key={line.id} value={line.id}>
                                {line.name} · {line.category}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="mt-2 flex items-start gap-2 text-sm text-sage-700">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 accent-rosie-500"
                            checked={Boolean(replaceById[item.id])}
                            onChange={(event) =>
                              setReplaceById((current) => ({ ...current, [item.id]: event.target.checked }))
                            }
                          />
                          <span>Replace a different amount already entered on that line</span>
                        </label>
                        <button
                          type="button"
                          className={`${buttonClass} mt-2`}
                          disabled={pending || !lineById[item.id]}
                          onClick={() =>
                            run({
                              ids: [item.id],
                              action: "match",
                              matchBudgetItemId: lineById[item.id],
                              replaceActual: Boolean(replaceById[item.id]),
                            })
                          }
                        >
                          Match line
                        </button>
                      </div>
                    ) : null}
                    {item.pending ? (
                      <p className="mt-2 text-sm text-sage-600">
                        This pending charge counts in the budget now. The amount updates when the bank posts it,
                        and the row is removed if the bank drops it.
                      </p>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {mode === "inbox" && selected.length > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-sage-200 bg-white/95 p-3 backdrop-blur sm:px-6">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 sm:flex-row sm:items-center">
            <p className="text-sm font-medium text-sage-700">{selected.length} selected</p>
            <select
              className={`${selectClass} sm:mt-0 sm:max-w-xs`}
              value={bulkCategory}
              onChange={(event) => setBulkCategory(event.target.value)}
            >
              <option value="">Category for selected</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={primaryClass}
                disabled={pending || !bulkCategory}
                onClick={() =>
                  run({ ids: selected, action: "category", categoryId: bulkCategory, saveRule: false })
                }
              >
                Assign
              </button>
              <button
                type="button"
                className={buttonClass}
                disabled={pending}
                onClick={() => run({ ids: selected, action: "exclude", saveRule: false })}
              >
                Ignore
              </button>
              <button
                type="button"
                className={buttonClass}
                disabled={pending}
                onClick={() => run({ ids: selected, action: "transfer", saveRule: false })}
              >
                Transfer
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
