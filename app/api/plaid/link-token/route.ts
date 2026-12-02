import { getPlaidApiUser } from "@/lib/plaid/api-auth";
import { createLinkTokenForUser } from "@/lib/plaid/gateway";
import { plaidErrorResponse, plaidJson } from "@/lib/plaid/http";

export const runtime = "nodejs";

export async function POST() {
  const auth = await getPlaidApiUser();
  if ("error" in auth) {
    return plaidJson({ error: auth.error }, auth.status);
  }

  try {
    const linkToken = await createLinkTokenForUser(auth.userId);
    return plaidJson({ link_token: linkToken });
  } catch (error) {
    return plaidErrorResponse(error);
  }
}
