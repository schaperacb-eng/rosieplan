"use client";

import { useRouter } from "next/navigation";

const selectClassName =
  "mt-1.5 w-full rounded-xl border border-sage-200 bg-cream px-4 py-2.5 text-sage-700 outline-none transition-colors focus:border-rosie-400 focus:ring-2 focus:ring-rosie-100";

type AccountOption = {
  id: string;
  name: string;
  mask: string | null;
};

export default function TransactionAccountFilter({
  accounts,
  selectedAccountId,
}: {
  accounts: AccountOption[];
  selectedAccountId: string | null;
}) {
  const router = useRouter();

  return (
    <label className="block text-sm font-medium text-sage-600">
      Account
      <select
        className={selectClassName}
        value={selectedAccountId ?? ""}
        onChange={(event) => {
          const value = event.target.value;
          router.push(value ? `/dashboard/transactions?account=${encodeURIComponent(value)}` : "/dashboard/transactions");
        }}
      >
        <option value="">All accounts</option>
        {accounts.map((account) => (
          <option key={account.id} value={account.id}>
            {account.name}
            {account.mask ? ` · ${account.mask}` : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
