import { containsPlaidCredential } from "@/lib/plaid/errors";

const SECRET_KEYS = new Set([
  "access_token",
  "public_token",
  "secret",
  "plaid_secret",
  "client_secret",
  "access_token_vault_id",
  "vault_secret_id",
]);

export class SecretLeakError extends Error {
  constructor() {
    super("Refusing to send a response that contains Plaid credentials.");
    this.name = "SecretLeakError";
  }
}

function walk(value: unknown): void {
  if (typeof value === "string") {
    if (containsPlaidCredential(value)) {
      throw new SecretLeakError();
    }
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item) => walk(item));
    return;
  }

  if (!value || typeof value !== "object") {
    return;
  }

  for (const [key, child] of Object.entries(value)) {
    if (SECRET_KEYS.has(key.toLowerCase())) {
      throw new SecretLeakError();
    }
    walk(child);
  }
}

/** Reject response bodies that carry Plaid tokens or secret field names. */
export function assertNoSecretFields(value: unknown): void {
  walk(value);
}
