import type {
  FinancialAccountStatusBadge,
  FinancialAccountType,
  MockFinancialAccount,
} from "@/lib/types/financial-account-ui";

export const financialAccountTypeOptions: {
  value: FinancialAccountType;
  label: string;
}[] = [
  { value: "checking", label: "Checking" },
  { value: "savings", label: "Savings" },
  { value: "credit_card", label: "Credit card" },
  { value: "cash", label: "Cash" },
  { value: "investment", label: "Investment (placeholder)" },
];

export function getFinancialAccountTypeLabel(type: FinancialAccountType): string {
  return financialAccountTypeOptions.find((option) => option.value === type)?.label ?? type;
}

export function formatFinancialAccountCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

export function formatFinancialAccountLastSynced(iso: string | null): string {
  if (!iso) {
    return "—";
  }

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function getFinancialAccountStatusBadge(
  account: MockFinancialAccount,
): FinancialAccountStatusBadge {
  if (account.status === "archived") {
    return "archived";
  }

  return account.connectionSource === "connected" ? "connected" : "manual";
}

export function getFinancialAccountStatusBadgeLabel(badge: FinancialAccountStatusBadge): string {
  switch (badge) {
    case "connected":
      return "Connected";
    case "manual":
      return "Manual";
    case "archived":
      return "Archived";
    default:
      return badge;
  }
}

export function sortFinancialAccounts(
  accounts: MockFinancialAccount[],
): MockFinancialAccount[] {
  return [...accounts].sort((left, right) => {
    if (left.status !== right.status) {
      return left.status === "active" ? -1 : 1;
    }

    return left.nickname.localeCompare(right.nickname, undefined, { sensitivity: "base" });
  });
}

export function parseBalanceInput(value: string): number {
  const trimmed = value.trim();
  if (trimmed === "") {
    return 0;
  }

  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : NaN;
}
