import "server-only";

import { safeDbMessage } from "@/lib/plaid/errors";

export type PlaidItemSummary = {
  id: string;
  institution_name: string | null;
  connection_status: string;
};

export type PlaidAccountSummary = {
  id: string;
  plaid_item_id: string | null;
  name: string;
  official_name: string | null;
  mask: string | null;
  account_kind: string;
  subtype: string | null;
  iso_currency_code: string;
  is_hidden: boolean;
};

export type ConnectedAccountView = {
  id: string;
  name: string;
  officialName: string | null;
  mask: string | null;
  accountKind: string;
  subtype: string | null;
  isoCurrencyCode: string;
  isHidden: boolean;
};

export type ConnectedInstitutionView = {
  id: string;
  institutionName: string;
  connectionStatus: string;
  accounts: ConnectedAccountView[];
};

type QueryFilter = {
  eq: (column: string, value: string) => QueryFilter;
  order: (
    column: string,
    options: { ascending: boolean },
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

export type PlaidConnectionReader = {
  from: (table: string) => {
    select: (columns: string) => QueryFilter;
  };
};

const ITEM_COLUMNS = "id, institution_name, connection_status";
const ACCOUNT_COLUMNS =
  "id, plaid_item_id, name, official_name, mask, account_kind, subtype, iso_currency_code, is_hidden";

function asItems(data: unknown): PlaidItemSummary[] {
  if (!Array.isArray(data)) {
    return [];
  }
  return data.flatMap((row) => {
    if (!row || typeof row !== "object") {
      return [];
    }
    const record = row as Partial<PlaidItemSummary>;
    if (!record.id) {
      return [];
    }
    return [
      {
        id: record.id,
        institution_name: record.institution_name ?? null,
        connection_status: record.connection_status ?? "pending_initial_sync",
      },
    ];
  });
}

function asAccounts(data: unknown): PlaidAccountSummary[] {
  if (!Array.isArray(data)) {
    return [];
  }
  return data.flatMap((row) => {
    if (!row || typeof row !== "object") {
      return [];
    }
    const record = row as Partial<PlaidAccountSummary>;
    if (!record.id || !record.name) {
      return [];
    }
    return [
      {
        id: record.id,
        plaid_item_id: record.plaid_item_id ?? null,
        name: record.name,
        official_name: record.official_name ?? null,
        mask: record.mask ?? null,
        account_kind: record.account_kind ?? "other",
        subtype: record.subtype ?? null,
        iso_currency_code: record.iso_currency_code ?? "USD",
        is_hidden: Boolean(record.is_hidden),
      },
    ];
  });
}

function toAccountView(account: PlaidAccountSummary): ConnectedAccountView {
  return {
    id: account.id,
    name: account.name,
    officialName: account.official_name,
    mask: account.mask,
    accountKind: account.account_kind,
    subtype: account.subtype,
    isoCurrencyCode: account.iso_currency_code,
    isHidden: account.is_hidden,
  };
}

export function groupPlaidConnections(
  items: PlaidItemSummary[],
  accounts: PlaidAccountSummary[],
): ConnectedInstitutionView[] {
  const groups = new Map<string, ConnectedInstitutionView>();

  const sortedItems = [...items].sort((left, right) =>
    (left.institution_name ?? "").localeCompare(right.institution_name ?? ""),
  );

  for (const item of sortedItems) {
    groups.set(item.id, {
      id: item.id,
      institutionName: item.institution_name?.trim() || "Connected institution",
      connectionStatus: item.connection_status,
      accounts: [],
    });
  }

  const sortedAccounts = [...accounts].sort((left, right) => left.name.localeCompare(right.name));
  for (const account of sortedAccounts) {
    const key = account.plaid_item_id ?? `account:${account.id}`;
    const existing = groups.get(key);
    if (existing) {
      existing.accounts.push(toAccountView(account));
      continue;
    }
    groups.set(key, {
      id: key,
      institutionName: "Connected institution",
      connectionStatus: "pending_initial_sync",
      accounts: [toAccountView(account)],
    });
  }

  return [...groups.values()];
}

export async function loadPlaidConnections(
  supabase: PlaidConnectionReader,
  userId: string,
): Promise<{ institutions: ConnectedInstitutionView[]; error: string | null }> {
  const [itemsResult, accountsResult] = await Promise.all([
    supabase
      .from("plaid_items_client")
      .select(ITEM_COLUMNS)
      .eq("user_id", userId)
      .order("institution_name", { ascending: true }),
    supabase
      .from("financial_accounts")
      .select(ACCOUNT_COLUMNS)
      .eq("user_id", userId)
      .eq("source", "plaid")
      .order("name", { ascending: true }),
  ]);

  if (itemsResult.error) {
    return {
      institutions: [],
      error: safeDbMessage(itemsResult.error.message, "Bank connections could not be loaded."),
    };
  }
  if (accountsResult.error) {
    return {
      institutions: [],
      error: safeDbMessage(accountsResult.error.message, "Bank accounts could not be loaded."),
    };
  }

  return {
    institutions: groupPlaidConnections(asItems(itemsResult.data), asAccounts(accountsResult.data)),
    error: null,
  };
}
