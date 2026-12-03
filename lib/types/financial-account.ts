export const ACCOUNT_KINDS = [
  "checking",
  "savings",
  "credit_card",
  "cash",
  "other",
] as const;

export type AccountKind = (typeof ACCOUNT_KINDS)[number];

export type FinancialAccountSource = "manual" | "plaid";

export const PLAID_CONNECTION_STATUSES = [
  "pending_initial_sync",
  "active",
  "syncing",
  "error",
  "login_required",
  "disconnected",
  "revoked",
] as const;

export type PlaidConnectionStatus = (typeof PLAID_CONNECTION_STATUSES)[number];

export type FinancialAccount = {
  id: string;
  user_id: string;
  household_id: string | null;
  name: string;
  account_kind: AccountKind;
  source: FinancialAccountSource;
  plaid_item_id: string | null;
  plaid_account_id: string | null;
  official_name: string | null;
  mask: string | null;
  subtype: string | null;
  iso_currency_code: string;
  is_hidden: boolean;
  linked_savings_account_id: string | null;
  linked_loan_id: string | null;
  created_at: string;
  updated_at: string;
};

/** Row shape of public.plaid_items_client. Vault id and sync internals are omitted. */
export type PlaidItemClient = {
  id: string;
  user_id: string;
  household_id: string | null;
  plaid_item_id: string;
  plaid_institution_id: string | null;
  institution_name: string | null;
  connection_status: PlaidConnectionStatus;
  consent_expiration_time: string | null;
  last_successful_sync_at: string | null;
  reauth_required_at: string | null;
  disconnected_at: string | null;
  created_at: string;
  updated_at: string;
};
