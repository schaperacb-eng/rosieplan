import "server-only";

import { createClient } from "@/lib/supabase/server";

export async function loadUnreviewedCount(): Promise<number> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return 0;
  }
  const { count, error } = await supabase
    .from("imported_transactions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("review_status", "unreviewed")
    .neq("provider_lifecycle", "removed")
    .is("superseded_by_imported_transaction_id", null);
  if (error || count == null) {
    return 0;
  }
  return count;
}
