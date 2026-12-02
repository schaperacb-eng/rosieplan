import { revalidatePath } from "next/cache";
import { getPlaidApiUser } from "@/lib/plaid/api-auth";
import { plaidErrorResponse, plaidJson } from "@/lib/plaid/http";
import { createPlaidGateway } from "@/lib/plaid/gateway";
import { syncPlaidItem } from "@/lib/plaid/sync-item";
import type { PlaidSyncClient } from "@/lib/plaid/sync-store";
import { createServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";

function readItemId(body: unknown): string | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  const value = (body as { plaid_item_id?: unknown }).plaid_item_id;
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 80 ? trimmed : null;
}

export async function POST(request: Request) {
  const auth = await getPlaidApiUser();
  if ("error" in auth) {
    return plaidJson({ error: auth.error }, auth.status);
  }

  let payload: unknown = {};
  const text = await request.text();
  if (text.trim()) {
    try {
      payload = JSON.parse(text);
    } catch {
      return plaidJson({ error: "Request body must be JSON." }, 400);
    }
  }

  const itemId = readItemId(payload);
  if (!itemId) {
    return plaidJson({ error: "Choose a bank connection to sync." }, 400);
  }

  try {
    const summary = await syncPlaidItem({
      supabase: createServiceClient() as unknown as PlaidSyncClient,
      gateway: createPlaidGateway(),
      userId: auth.userId,
      itemRowId: itemId,
    });
    revalidatePath("/dashboard/accounts");
    revalidatePath("/dashboard/transactions");
    return plaidJson({
      ok: summary.ok,
      connectionStatus: summary.connectionStatus,
      added: summary.added,
      modified: summary.modified,
      removed: summary.removed,
      error: summary.error,
    });
  } catch (error) {
    return plaidErrorResponse(error);
  }
}
