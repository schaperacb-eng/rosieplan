import { revalidatePath } from "next/cache";
import { getPlaidApiUser } from "@/lib/plaid/api-auth";
import { connectPlaidItem, toClientExchangeResponse } from "@/lib/plaid/connect-bank";
import { parseExchangePublicTokenRequest } from "@/lib/plaid/exchange-request";
import { createPlaidGateway } from "@/lib/plaid/gateway";
import { plaidErrorResponse, plaidJson } from "@/lib/plaid/http";
import { createSupabasePlaidConnectionStore, type PlaidServiceClient } from "@/lib/plaid/store";
import { createServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await getPlaidApiUser();
  if ("error" in auth) {
    return plaidJson({ error: auth.error }, auth.status);
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return plaidJson({ error: "Request body must be JSON." }, 400);
  }

  const parsed = parseExchangePublicTokenRequest(payload);
  if ("error" in parsed) {
    return plaidJson({ error: parsed.error }, 400);
  }

  try {
    const result = await connectPlaidItem({
      userId: auth.userId,
      publicToken: parsed.publicToken,
      institutionFallback: parsed.institution,
      gateway: createPlaidGateway(),
      store: createSupabasePlaidConnectionStore(
        createServiceClient() as unknown as PlaidServiceClient,
        auth.userId,
      ),
    });
    revalidatePath("/dashboard/accounts");
    return plaidJson(toClientExchangeResponse(result));
  } catch (error) {
    return plaidErrorResponse(error);
  }
}
