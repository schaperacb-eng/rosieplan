import "server-only";

import { Plaid, type PlaidClient } from "plaid";
import { createPlaidClient } from "@/lib/plaid/client";
import { getPlaidConfig, PLAID_CLIENT_NAME, type PlaidConfig } from "@/lib/plaid/config";
import { PlaidConfigError, PlaidConnectError, describePlaidFailure } from "@/lib/plaid/errors";
import { dedupePlaidAccounts } from "@/lib/plaid/map-account";
import { toRemovedSyncTransaction, toSyncTransaction, type PlaidSyncPage } from "@/lib/plaid/sync-page";
import type { PlaidAccountsFetch, PlaidGateway } from "@/lib/plaid/types";

function clip(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

function emptyToNull(value: string | null | undefined, max: number): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed ? clip(trimmed, max) : null;
}

function parseConsent(value: string | null | undefined): string | null {
  if (!value?.trim()) {
    return null;
  }
  const time = Date.parse(value);
  if (Number.isNaN(time)) {
    return null;
  }
  return new Date(time).toISOString();
}

async function wrapPlaid<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof PlaidConfigError || error instanceof PlaidConnectError) {
      throw error;
    }
    const failure = describePlaidFailure(error);
    throw new PlaidConnectError(failure.message, failure.status, failure.plaidErrorCode);
  }
}

export function createPlaidGateway(options?: {
  client?: PlaidClient;
  config?: PlaidConfig;
}): PlaidGateway {
  const resolveConfig = () => options?.config ?? getPlaidConfig();
  const resolveClient = () => options?.client ?? createPlaidClient(resolveConfig());

  return {
    async createLinkToken(userId: string) {
      const trimmedUserId = userId.trim();
      if (!trimmedUserId || trimmedUserId.length > 128) {
        throw new PlaidConnectError("A signed-in user is required.", 401);
      }

      const config = resolveConfig();
      const client = resolveClient();
      const request = {
        client_name: PLAID_CLIENT_NAME,
        language: "en",
        country_codes: [Plaid.CountryCode.Us],
        user: { client_user_id: trimmedUserId },
        products: [Plaid.Products.Transactions],
        transactions: { days_requested: config.transactionsDaysRequested },
        ...(config.webhookUrl ? { webhook: config.webhookUrl } : {}),
        ...(config.redirectUri ? { redirect_uri: config.redirectUri } : {}),
      };

      const response = await wrapPlaid(() => client.link.createToken(request));
      const linkToken = response.link_token?.trim() ?? "";
      if (!linkToken) {
        throw new PlaidConnectError("Plaid did not return a link token.", 502);
      }
      return linkToken;
    },

    async exchangePublicToken(publicToken: string) {
      const client = resolveClient();
      const response = await wrapPlaid(() =>
        client.item.exchangePublicToken({ public_token: publicToken }),
      );
      const accessToken = response.access_token?.trim() ?? "";
      const itemId = response.item_id?.trim() ?? "";
      if (!accessToken || !itemId) {
        throw new PlaidConnectError("Plaid did not return an item for that public token.", 502);
      }
      return { accessToken, itemId: clip(itemId, 200) };
    },

    async fetchAccounts(accessToken: string) {
      const client = resolveClient();
      const response = await wrapPlaid(() => client.accounts.get({ access_token: accessToken }));
      const fetched: PlaidAccountsFetch = {
        accounts: dedupePlaidAccounts(response.accounts ?? []),
        institutionId: emptyToNull(response.item?.institution_id, 64),
        institutionName: emptyToNull(response.item?.institution_name, 200),
        consentExpirationTime: parseConsent(response.item?.consent_expiration_time),
      };
      return fetched;
    },

    async syncTransactions(accessToken: string, cursor: string | null) {
      const client = resolveClient();
      const response = await wrapPlaid(() =>
        client.transactions.sync({
          access_token: accessToken,
          count: 100,
          options: { include_original_description: true },
          ...(cursor ? { cursor } : {}),
        }),
      );
      const page: PlaidSyncPage = {
        added: (response.added ?? []).flatMap((transaction) => {
          const mapped = toSyncTransaction(transaction);
          return mapped ? [mapped] : [];
        }),
        modified: (response.modified ?? []).flatMap((transaction) => {
          const mapped = toSyncTransaction(transaction);
          return mapped ? [mapped] : [];
        }),
        removed: (response.removed ?? []).flatMap((transaction) => {
          const mapped = toRemovedSyncTransaction(transaction);
          return mapped ? [mapped] : [];
        }),
        nextCursor: response.next_cursor ?? "",
        hasMore: Boolean(response.has_more),
        accounts: dedupePlaidAccounts(response.accounts ?? []),
      };
      return page;
    },

    async removeItem(accessToken: string) {
      const client = resolveClient();
      await wrapPlaid(() => client.item.remove({ access_token: accessToken }));
    },
  };
}

export async function createLinkTokenForUser(userId: string): Promise<string> {
  return createPlaidGateway().createLinkToken(userId);
}
