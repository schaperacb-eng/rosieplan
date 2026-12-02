import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { PlaidConfigError } from "@/lib/plaid/errors";

/**
 * Service-role client for server routes that already verified the signed-in user.
 * Bypasses RLS. Never import this from a client component.
 */
export function createServiceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    throw new PlaidConfigError(
      "Server is missing Supabase service configuration (NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY).",
    );
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
