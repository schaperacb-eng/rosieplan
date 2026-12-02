import { PlaidConnectError } from "@/lib/plaid/errors";
import type {
  ConnectPlaidItemInput,
  ConnectPlaidItemResult,
  ConnectedAccountResult,
} from "@/lib/plaid/types";

const INITIAL_STATUS = "pending_initial_sync" as const;

function clip(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

function displayInstitutionName(
  plaidName: string | null,
  plaidInstitutionId: string | null,
  fallback: ConnectPlaidItemInput["institutionFallback"],
): string | null {
  if (plaidName) {
    return plaidName;
  }
  if (!fallback?.name) {
    return null;
  }
  const fallbackId = fallback.institutionId.trim();
  if (fallbackId && plaidInstitutionId && fallbackId !== plaidInstitutionId) {
    return null;
  }
  const name = fallback.name.trim();
  return name ? clip(name, 200) : null;
}

function toClientAccounts(
  accounts: ConnectPlaidItemResult["accounts"],
): ConnectedAccountResult[] {
  return accounts.map((account) => ({
    id: account.id,
    name: account.name,
    mask: account.mask,
    accountKind: account.accountKind,
    subtype: account.subtype,
  }));
}

export function toClientExchangeResponse(result: ConnectPlaidItemResult): ConnectPlaidItemResult {
  return {
    item: {
      id: result.item.id,
      institutionName: result.item.institutionName,
      connectionStatus: result.item.connectionStatus,
    },
    accounts: toClientAccounts(result.accounts),
  };
}

async function discardRemoteItem(
  gateway: ConnectPlaidItemInput["gateway"],
  accessToken: string,
): Promise<void> {
  try {
    await gateway.removeItem(accessToken);
  } catch {
    // Local rows are already gone. A leftover Sandbox Item can be removed in the Plaid dashboard.
  }
}

export async function connectPlaidItem(
  input: ConnectPlaidItemInput,
): Promise<ConnectPlaidItemResult> {
  const userId = input.userId.trim();
  if (!userId) {
    throw new PlaidConnectError("You must be signed in to connect a bank.", 401);
  }

  let accessToken: string | null = null;
  let itemRowId: string | null = null;

  try {
    const exchanged = await input.gateway.exchangePublicToken(input.publicToken);
    accessToken = exchanged.accessToken;
    const fetched = await input.gateway.fetchAccounts(accessToken);
    const institutionId = fetched.institutionId;
    const institutionName = displayInstitutionName(
      fetched.institutionName,
      institutionId,
      input.institutionFallback,
    );

    const item = await input.store.insertItem({
      userId,
      plaidItemId: exchanged.itemId,
      plaidInstitutionId: institutionId,
      institutionName,
      consentExpirationTime: fetched.consentExpirationTime,
    });
    itemRowId = item.id;

    await input.store.storeAccessToken(item.id, accessToken);
    const accounts = await input.store.insertAccounts(
      fetched.accounts.map((account) => ({
        userId,
        plaidItemRowId: item.id,
        plaidAccountId: account.plaidAccountId,
        name: account.name,
        officialName: account.officialName,
        mask: account.mask,
        subtype: account.subtype,
        accountKind: account.accountKind,
        isoCurrencyCode: account.isoCurrencyCode,
        currentBalance: account.currentBalance,
        availableBalance: account.availableBalance,
        balanceLimit: account.balanceLimit,
      })),
    );

    return toClientExchangeResponse({
      item: {
        id: item.id,
        institutionName,
        connectionStatus: INITIAL_STATUS,
      },
      accounts,
    });
  } catch (error) {
    const alreadyConnected = error instanceof PlaidConnectError && error.status === 409;
    if (itemRowId) {
      try {
        await input.store.rollback(itemRowId);
      } catch {
        // Keep the original failure. Rollback errors must not include the access token.
      }
    }
    // A duplicate Item is already saved. Removing it here would disconnect that bank.
    if (accessToken && !alreadyConnected) {
      await discardRemoteItem(input.gateway, accessToken);
    }
    if (error instanceof PlaidConnectError) {
      throw error;
    }
    throw new PlaidConnectError("The bank connection could not be saved.", 500);
  }
}
