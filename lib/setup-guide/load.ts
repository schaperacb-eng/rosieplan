import "server-only";

import { createClient } from "@/lib/supabase/server";
import {
  emptySetupGuideSnapshot,
  isSetupGuideStatus,
  normalizeAcknowledgedSteps,
  toSetupGuideSnapshot,
  type OnboardingRow,
  type SetupGuideSnapshot,
  type SetupSignals,
} from "@/lib/setup-guide/progress";

type RowQuery = PromiseLike<{ data: unknown; error: { message: string } | null }>;

async function hasRow(query: RowQuery): Promise<boolean> {
  const { data, error } = await query;
  return !error && Array.isArray(data) && data.length > 0;
}

async function loadSignals(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<SetupSignals> {
  const [hasIncome, hasCategory, hasBank, hasTransactions, hasSavings, hasDebt] =
    await Promise.all([
      hasRow(
        supabase
          .from("budget_items")
          .select("id")
          .eq("user_id", userId)
          .eq("type", "income")
          .limit(1),
      ),
      hasRow(supabase.from("categories").select("id").eq("user_id", userId).limit(1)),
      hasRow(
        supabase
          .from("plaid_items_client")
          .select("id")
          .eq("user_id", userId)
          .not("connection_status", "in", "(disconnected,revoked)")
          .limit(1),
      ),
      hasRow(
        supabase
          .from("imported_transactions")
          .select("id")
          .eq("user_id", userId)
          .neq("provider_lifecycle", "removed")
          .is("superseded_by_imported_transaction_id", null)
          .limit(1),
      ),
      hasRow(supabase.from("savings_accounts").select("id").eq("user_id", userId).limit(1)),
      hasRow(supabase.from("loans").select("id").eq("user_id", userId).limit(1)),
    ]);

  return { hasIncome, hasCategory, hasBank, hasTransactions, hasSavings, hasDebt };
}

function rowFromRecord(data: unknown): OnboardingRow | null {
  if (!data || typeof data !== "object") {
    return null;
  }
  const record = data as Record<string, unknown>;
  const status = typeof record.status === "string" ? record.status : "not_started";
  return {
    promptOnLogin: record.prompt_on_login === true,
    status: isSetupGuideStatus(status) ? status : "not_started",
    currentStep: typeof record.current_step === "string" ? record.current_step : "welcome",
    acknowledgedSteps: normalizeAcknowledgedSteps(record.acknowledged_steps),
  };
}

export async function loadSetupGuide(): Promise<SetupGuideSnapshot> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return emptySetupGuideSnapshot();
    }

    const { data, error } = await supabase
      .from("user_onboarding")
      .select("prompt_on_login, status, current_step, acknowledged_steps")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      return emptySetupGuideSnapshot();
    }

    const signals = await loadSignals(supabase, user.id);
    return toSetupGuideSnapshot(rowFromRecord(data), signals, true);
  } catch {
    return emptySetupGuideSnapshot();
  }
}
