const PLAID_CREDENTIAL =
  /(?:access|public)-(?:sandbox|development|production)-[A-Za-z0-9_-]+/;

const PLAID_CREDENTIAL_GLOBAL =
  /(?:access|public)-(?:sandbox|development|production)-[A-Za-z0-9_-]+/g;

export class PlaidConfigError extends Error {
  readonly status = 500;

  constructor(message: string) {
    super(message);
    this.name = "PlaidConfigError";
  }
}

export class PlaidConnectError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "PlaidConnectError";
    this.status = status;
  }
}

export function redactSecrets(value: string): string {
  return value.replace(PLAID_CREDENTIAL_GLOBAL, "[redacted]");
}

export function containsPlaidCredential(value: string): boolean {
  return PLAID_CREDENTIAL.test(value);
}

type PlaidErrorBody = {
  errorCode?: string;
  errorMessage?: string;
  displayMessage?: string;
};

function readPlaidSdkError(
  error: unknown,
): { statusCode?: number; body: PlaidErrorBody } | null {
  if (!error || typeof error !== "object") {
    return null;
  }

  const record = error as {
    name?: unknown;
    statusCode?: unknown;
    body?: unknown;
  };

  if (record.name !== "PlaidError") {
    return null;
  }

  return {
    statusCode: typeof record.statusCode === "number" ? record.statusCode : undefined,
    body: readPlaidErrorBody(record.body),
  };
}

function readPlaidErrorBody(body: unknown): PlaidErrorBody {
  if (!body || typeof body !== "object") {
    return {};
  }

  const record = body as Record<string, unknown>;
  const displayMessage =
    typeof record.display_message === "string" ? record.display_message.trim() : "";

  return {
    errorCode: typeof record.error_code === "string" ? record.error_code.trim() : undefined,
    errorMessage:
      typeof record.error_message === "string" ? record.error_message.trim() : undefined,
    displayMessage: displayMessage || undefined,
  };
}

function safePlaidText(value: string, fallback: string): string {
  const redacted = redactSecrets(value).trim();
  if (!redacted || containsPlaidCredential(redacted) || redacted !== value.trim()) {
    return fallback;
  }
  return redacted;
}

export function toSafePlaidFailure(error: unknown): { message: string; status: number } {
  if (error instanceof PlaidConfigError || error instanceof PlaidConnectError) {
    return { message: error.message, status: error.status };
  }

  const plaidError = readPlaidSdkError(error);
  if (!plaidError) {
    return { message: "The bank connection could not be completed.", status: 502 };
  }

  if (plaidError.statusCode === 401 || plaidError.statusCode === 403) {
    return {
      message: "Plaid rejected the API credentials. Check PLAID_CLIENT_ID, PLAID_SECRET, and PLAID_ENV.",
      status: 500,
    };
  }

  if (plaidError.statusCode === 429) {
    return {
      message: "Plaid is rate limiting requests. Try again in a few minutes.",
      status: 503,
    };
  }

  const fallback = "Plaid could not complete the request.";
  const detail = plaidError.body.displayMessage
    ? safePlaidText(plaidError.body.displayMessage, fallback)
    : plaidError.body.errorCode && plaidError.body.errorMessage
      ? safePlaidText(
          `${plaidError.body.errorCode}: ${plaidError.body.errorMessage}`,
          fallback,
        )
      : fallback;

  return {
    message: detail,
    status: plaidError.statusCode === 400 ? 400 : 502,
  };
}

export function safeDbMessage(message: string, fallback: string): string {
  const redacted = redactSecrets(message);
  if (containsPlaidCredential(message) || redacted !== message) {
    return fallback;
  }

  if (
    /could not find the function|schema cache/i.test(redacted) &&
    /plaid_access_token/i.test(redacted)
  ) {
    return "Database is missing the Plaid Vault helpers. Apply the latest bank migrations and reload the API schema.";
  }

  if (
    /does not exist|schema cache/i.test(redacted) &&
    /plaid_items|financial_accounts|plaid_items_client/i.test(redacted)
  ) {
    return "Bank tables are not available yet. Apply the bank migrations and reload the API schema.";
  }

  return redacted || fallback;
}
