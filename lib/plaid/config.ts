import "server-only";

import { PlaidConfigError } from "@/lib/plaid/errors";

export const PLAID_CLIENT_NAME = "RosiePlan";
export const DEFAULT_TRANSACTIONS_DAYS_REQUESTED = 90;

export type PlaidEnvName = "sandbox" | "production";

export type PlaidConfig = {
  clientId: string;
  secret: string;
  env: PlaidEnvName;
  transactionsDaysRequested: number;
  webhookUrl: string | null;
  redirectUri: string | null;
};

function readOptional(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

function readEnvName(): PlaidEnvName {
  const raw = (readOptional("PLAID_ENV") ?? "sandbox").toLowerCase();
  if (raw === "sandbox" || raw === "production") {
    return raw;
  }
  throw new PlaidConfigError("PLAID_ENV must be sandbox or production.");
}

function readDaysRequested(): number {
  const raw = readOptional("PLAID_TRANSACTIONS_DAYS_REQUESTED");
  if (!raw) {
    return DEFAULT_TRANSACTIONS_DAYS_REQUESTED;
  }
  if (!/^\d+$/.test(raw)) {
    throw new PlaidConfigError(
      "PLAID_TRANSACTIONS_DAYS_REQUESTED must be an integer from 1 to 730.",
    );
  }
  const days = Number(raw);
  if (days < 1 || days > 730) {
    throw new PlaidConfigError(
      "PLAID_TRANSACTIONS_DAYS_REQUESTED must be an integer from 1 to 730.",
    );
  }
  return days;
}

function readWebhookUrl(): string | null {
  const value = readOptional("PLAID_WEBHOOK_URL");
  if (!value) {
    return null;
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new PlaidConfigError("PLAID_WEBHOOK_URL must be an https URL.");
  }

  if (url.protocol !== "https:") {
    throw new PlaidConfigError("PLAID_WEBHOOK_URL must be an https URL.");
  }

  return url.toString();
}

function readRedirectUri(): string | null {
  const value = readOptional("PLAID_REDIRECT_URI");
  if (!value) {
    return null;
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new PlaidConfigError("PLAID_REDIRECT_URI must be an https URL or http://localhost.");
  }

  const localhost = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  const allowed = url.protocol === "https:" || (url.protocol === "http:" && localhost);
  if (!allowed) {
    throw new PlaidConfigError("PLAID_REDIRECT_URI must be an https URL or http://localhost.");
  }

  return url.toString();
}

export function getPlaidConfig(): PlaidConfig {
  const clientId = readOptional("PLAID_CLIENT_ID");
  const secret = readOptional("PLAID_SECRET");
  if (!clientId || !secret) {
    throw new PlaidConfigError("Server is missing PLAID_CLIENT_ID or PLAID_SECRET.");
  }

  return {
    clientId,
    secret,
    env: readEnvName(),
    transactionsDaysRequested: readDaysRequested(),
    webhookUrl: readWebhookUrl(),
    redirectUri: readRedirectUri(),
  };
}
