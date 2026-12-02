import { PlaidConfigError, PlaidConnectError, toSafePlaidFailure } from "@/lib/plaid/errors";
import { assertNoSecretFields } from "@/lib/plaid/secrets";

const NO_STORE = { "Cache-Control": "no-store" };

export function plaidJson(body: unknown, status = 200): Response {
  try {
    assertNoSecretFields(body);
  } catch {
    return Response.json(
      { error: "The bank connection could not be completed." },
      { status: 500, headers: NO_STORE },
    );
  }

  return Response.json(body, { status, headers: NO_STORE });
}

export function plaidErrorResponse(error: unknown): Response {
  if (error instanceof PlaidConfigError || error instanceof PlaidConnectError) {
    return plaidJson({ error: error.message }, error.status);
  }

  const failure = toSafePlaidFailure(error);
  return plaidJson({ error: failure.message }, failure.status);
}
