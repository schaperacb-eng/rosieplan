import type { MappedPlaidAccount } from "@/lib/plaid/map-account";
import type { InstitutionFallback } from "@/lib/plaid/exchange-request";
import type { PlaidSyncPage } from "@/lib/plaid/sync-page";
import type { PlaidConnectionStatus } from "@/lib/types/financial-account";

export type PlaidAccountsFetch = {
  accounts: MappedPlaidAccount[];
  institutionId: string | null;
  institutionName: string | null;
  consentExpirationTime: string | null;
};

export type PlaidGateway = {
  createLinkToken: (userId: string) => Promise<string>;
  exchangePublicToken: (
    publicToken: string,
  ) => Promise<{ accessToken: string; itemId: string }>;
  fetchAccounts: (accessToken: string) => Promise<PlaidAccountsFetch>;
  removeItem: (accessToken: string) => Promise<void>;
  syncTransactions: (accessToken: string, cursor: string | null) => Promise<PlaidSyncPage>;
};

export type NewPlaidItem = {
  userId: string;
  plaidItemId: string;
  plaidInstitutionId: string | null;
  institutionName: string | null;
  consentExpirationTime: string | null;
};

export type NewFinancialAccount = {
  userId: string;
  plaidItemRowId: string;
  plaidAccountId: string;
  name: string;
  officialName: string | null;
  mask: string | null;
  subtype: string | null;
  accountKind: MappedPlaidAccount["accountKind"];
  isoCurrencyCode: string;
  currentBalance: number | null;
  availableBalance: number | null;
  balanceLimit: number | null;
};

export type StoredFinancialAccount = {
  id: string;
  name: string;
  mask: string | null;
  accountKind: string;
  subtype: string | null;
};

export type PlaidConnectionStore = {
  insertItem: (item: NewPlaidItem) => Promise<{ id: string }>;
  storeAccessToken: (plaidItemRowId: string, accessToken: string) => Promise<void>;
  insertAccounts: (accounts: NewFinancialAccount[]) => Promise<StoredFinancialAccount[]>;
  rollback: (plaidItemRowId: string) => Promise<void>;
};

export type ConnectPlaidItemInput = {
  userId: string;
  publicToken: string;
  institutionFallback: InstitutionFallback | null;
  gateway: PlaidGateway;
  store: PlaidConnectionStore;
};

export type ConnectedAccountResult = {
  id: string;
  name: string;
  mask: string | null;
  accountKind: string;
  subtype: string | null;
};

export type ConnectPlaidItemResult = {
  item: {
    id: string;
    institutionName: string | null;
    connectionStatus: PlaidConnectionStatus;
  };
  accounts: ConnectedAccountResult[];
};
