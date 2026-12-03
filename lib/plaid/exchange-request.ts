export type InstitutionFallback = {
  name: string;
  institutionId: string;
};

export type ExchangePublicTokenRequest = {
  publicToken: string;
  institution: InstitutionFallback | null;
};

const MAX_PUBLIC_TOKEN_LENGTH = 512;
const MAX_INSTITUTION_NAME_LENGTH = 200;
const MAX_INSTITUTION_ID_LENGTH = 64;

function parseInstitution(
  value: unknown,
): { value: InstitutionFallback | null } | { error: string } {
  if (value == null) {
    return { value: null };
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    return { error: "Institution metadata is invalid." };
  }

  const record = value as Record<string, unknown>;
  const name =
    typeof record.name === "string"
      ? record.name.trim().slice(0, MAX_INSTITUTION_NAME_LENGTH)
      : "";
  const institutionId =
    typeof record.institution_id === "string"
      ? record.institution_id.trim().slice(0, MAX_INSTITUTION_ID_LENGTH)
      : "";

  if (!name && !institutionId) {
    return { value: null };
  }

  return { value: { name, institutionId } };
}

/**
 * Accepts the public token and optional Link institution metadata.
 * Ignores client-supplied user ids and access tokens.
 */
export function parseExchangePublicTokenRequest(
  body: unknown,
): ExchangePublicTokenRequest | { error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Request body must be a JSON object." };
  }

  const record = body as Record<string, unknown>;
  if (typeof record.public_token !== "string" || record.public_token.trim().length === 0) {
    return { error: "A Plaid public token is required." };
  }

  const publicToken = record.public_token.trim();
  if (publicToken.length > MAX_PUBLIC_TOKEN_LENGTH) {
    return { error: "The Plaid public token is invalid." };
  }

  const institution = parseInstitution(record.institution);
  if ("error" in institution) {
    return institution;
  }

  return { publicToken, institution: institution.value };
}
