import SavingsDashboard from "@/components/savings-dashboard";
import type { BudgetItem } from "@/lib/types/budget";
import type { SavingsAccount } from "@/lib/types/savings";
import { requireUser } from "@/lib/supabase/auth";

export default async function SavingsPage() {
  const { supabase, user } = await requireUser();

  const [{ data: accountsData, error: accountsError }, { data: transferItemsData, error: transferItemsError }] =
    await Promise.all([
      supabase
        .from("savings_accounts")
        .select("*")
        .eq("user_id", user.id)
        .order("name", { ascending: true }),
      supabase
        .from("budget_items")
        .select("*")
        .eq("user_id", user.id)
        .eq("type", "savings")
        .order("transaction_date", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: true }),
    ]);

  if (accountsError) {
    throw new Error(accountsError.message);
  }

  if (transferItemsError) {
    throw new Error(transferItemsError.message);
  }

  const accounts = (accountsData ?? []) as SavingsAccount[];
  const transferItems = (transferItemsData ?? []) as BudgetItem[];
  const email = user.email ?? "your account";

  return (
    <SavingsDashboard
      accounts={accounts}
      transferItems={transferItems}
      userEmail={email}
    />
  );
}
