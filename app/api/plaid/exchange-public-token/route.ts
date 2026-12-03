import { revalidatePath } from "next/cache";
import { getPlaidApiUser } from "@/lib/plaid/api-auth";
import { connectPlaidItem, toClientExchangeResponse } from "@/lib/plaid/connect-bank";
import { parseExchangePublicTokenRequest } from "@/lib/plaid/exchange-request";
import { createPlaidGateway } from "@/lib/plaid/gateway";
import { describePlaidFailure } from "@/lib/plaid/errors";
import { plaidErrorResponse, plaidJson } from "@/lib/plaid/http";
import { createSupabasePlaidConnectionStore, type PlaidServiceClient } from "@/lib/plaid/store";
import { syncPlaidItem } from "@/lib/plaid/sync-item";
import type { PlaidSyncClient } from "@/lib/plaid/sync-store";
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
    const service = createServiceClient();
    const gateway = createPlaidGateway();
    const result = await connectPlaidItem({
      userId: auth.userId,
      publicToken: parsed.publicToken,
      institutionFallback: parsed.institution,
      gateway,
      store: createSupabasePlaidConnectionStore(
        service as unknown as PlaidServiceClient,
        auth.userId,
      ),
    });
    const sync = await syncPlaidItem({
      supabase: service as unknown as PlaidSyncClient,
      gateway,
      userId: auth.userId,
      itemRowId: result.item.id,
    }).catch((error: unknown) => ({
      ok: false,
      connectionStatus: result.item.connectionStatus,
      added: 0,
      modified: 0,
      removed: 0,
      error: describePlaidFailure(error).message,
    }));
    revalidatePath("/dashboard/accounts");
    revalidatePath("/dashboard/transactions");
    return plaidJson({
      ...toClientExchangeResponse({
        ...result,
        item: { ...result.item, connectionStatus: sync.connectionStatus },
      }),
      sync: {
        added: sync.added,
        modified: sync.modified,
        removed: sync.removed,
        error: sync.error,
      },
    });
  } catch (error) {
    return plaidErrorResponse(error);
  }
}
