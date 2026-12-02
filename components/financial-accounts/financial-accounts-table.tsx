import AccountStatusBadge from "@/components/financial-accounts/account-status-badge";
import AccountTypeIcon from "@/components/financial-accounts/account-type-icon";
import {
  formatFinancialAccountCurrency,
  formatFinancialAccountLastSynced,
  getFinancialAccountStatusBadge,
} from "@/lib/financial-accounts/utils";
import type { MockFinancialAccount } from "@/lib/types/financial-account-ui";

const secondaryButtonClassName =
  "rounded-full border border-sage-200 bg-white px-3 py-1 text-xs font-medium text-sage-700 transition-colors hover:bg-sage-50";

type FinancialAccountsTableProps = {
  accounts: MockFinancialAccount[];
  onEdit: (account: MockFinancialAccount) => void;
};

export default function FinancialAccountsTable({
  accounts,
  onEdit,
}: FinancialAccountsTableProps) {
  return (
    <section className="rounded-2xl border border-sage-100 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-sage-100 bg-cream/60 text-sage-600">
            <tr>
              <th className="w-10 px-3 py-2 font-medium" aria-label="Account type" />
              <th className="px-3 py-2 font-medium">Account Name</th>
              <th className="px-3 py-2 text-right font-medium">Balance</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Last Synced</th>
              <th className="px-3 py-2 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sage-100">
            {accounts.map((account) => {
              const isArchived = account.status === "archived";
              const statusBadge = getFinancialAccountStatusBadge(account);

              return (
                <tr
                  key={account.id}
                  className={`text-sage-700 ${isArchived ? "text-sage-500" : ""}`}
                >
                  <td className="px-3 py-2">
                    <span className="flex h-7 w-7 items-center justify-center">
                      <AccountTypeIcon type={account.accountType} />
                    </span>
                  </td>
                  <td className={`px-3 py-2 font-medium ${isArchived ? "font-normal" : ""}`}>
                    {account.nickname}
                  </td>
                  <td
                    className={`px-3 py-2 text-right tabular-nums ${
                      account.currentBalance < 0 ? "text-rosie-600" : ""
                    } ${isArchived ? "" : "font-medium"}`}
                  >
                    {formatFinancialAccountCurrency(account.currentBalance)}
                  </td>
                  <td className="px-3 py-2">
                    <AccountStatusBadge status={statusBadge} />
                  </td>
                  <td className="px-3 py-2 text-sage-600 tabular-nums">
                    {formatFinancialAccountLastSynced(account.lastSyncedAt)}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => onEdit(account)}
                        className={secondaryButtonClassName}
                      >
                        Edit
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
