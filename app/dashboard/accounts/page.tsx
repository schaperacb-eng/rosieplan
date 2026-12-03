import ConnectedAccounts from "@/components/connected-accounts";
import { shouldShowSandboxHint } from "@/lib/plaid/connection-status";
import { loadPlaidConnections, type PlaidConnectionReader } from "@/lib/plaid/load-connections";
import { requireUser } from "@/lib/supabase/auth";

export default async function AccountsPage() {
  const { supabase, user } = await requireUser();
  const loaded = await loadPlaidConnections(
    supabase as unknown as PlaidConnectionReader,
    user.id,
  );

  return (
    <ConnectedAccounts
      institutions={loaded.institutions}
      loadError={loaded.error}
      showSandboxHint={shouldShowSandboxHint(process.env.PLAID_ENV)}
      userEmail={user.email ?? "your account"}
    />
  );
}
