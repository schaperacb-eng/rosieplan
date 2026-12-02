import { getFinancialAccountStatusBadgeLabel } from "@/lib/financial-accounts/utils";
import type { FinancialAccountStatusBadge } from "@/lib/types/financial-account-ui";

type AccountStatusBadgeProps = {
  status: FinancialAccountStatusBadge;
};

const badgeClassNames: Record<FinancialAccountStatusBadge, string> = {
  connected: "bg-emerald-50 text-emerald-800",
  manual: "bg-sage-100 text-sage-700",
  archived: "bg-sage-50 text-sage-500",
};

export default function AccountStatusBadge({ status }: AccountStatusBadgeProps) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${badgeClassNames[status]}`}
    >
      {getFinancialAccountStatusBadgeLabel(status)}
    </span>
  );
}
