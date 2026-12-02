"use client";

import { reviewTransactions } from "@/app/dashboard/transactions/actions";
import { useRouter } from "next/navigation";
import { useState } from "react";

export type ApplyLineOption = {
  id: string;
  name: string;
  category: string;
};

export default function TransactionLineApply({
  transactionId,
  categoryId,
  appliedLineId,
  lines,
}: {
  transactionId: string;
  categoryId: string | null;
  appliedLineId: string | null;
  lines: ApplyLineOption[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(appliedLineId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <label className="mt-2 block max-w-md text-sm text-sage-600">
      Apply to a planned line
      <select
        className="mt-1 w-full rounded-xl border border-sage-200 bg-cream px-3 py-2 text-sm text-sage-700 outline-none focus:border-rosie-400 disabled:opacity-60"
        value={value}
        disabled={pending}
        onChange={async (event) => {
          const next = event.target.value;
          setValue(next);
          setPending(true);
          setError(null);
          const result = await reviewTransactions({
            ids: [transactionId],
            action: "category",
            categoryId: categoryId ?? undefined,
            plannedBudgetItemId: next || null,
          });
          setPending(false);
          if (result.error) {
            setError(result.error);
            setValue(appliedLineId ?? "");
            return;
          }
          router.refresh();
        }}
      >
        <option value="">None — its own budget line</option>
        {lines.map((line) => (
          <option key={line.id} value={line.id}>
            {line.name} · {line.category}
          </option>
        ))}
      </select>
      {error ? <span className="mt-1 block text-rosie-600">{error}</span> : null}
    </label>
  );
}
