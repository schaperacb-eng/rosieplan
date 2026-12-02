import DashboardNav, { DashboardMobileNav } from "@/components/dashboard-nav";
import LogoutButton from "@/components/logout-button";
import { loadUnreviewedCount } from "@/lib/plaid/review-count";
import { loadSpendingPlanPageData } from "@/lib/spending-plan/load-spending-plan-data";
import { SpendingPlanProvider } from "@/lib/spending-plan/spending-plan-context";
import { requireUser } from "@/lib/supabase/auth";
import Link from "next/link";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { supabase, user } = await requireUser();
  const [reviewCount, spendingPlanData] = await Promise.all([
    loadUnreviewedCount(),
    loadSpendingPlanPageData(supabase, user.id),
  ]);

  return (
    <div className="flex min-h-full flex-col bg-cream">
      <script src="https://cdn.plaid.com/link/v2/stable/link-initialize.js" async />
      <SpendingPlanProvider
        initialPlans={spendingPlanData.plans}
        initialSelectedPlanId={spendingPlanData.initialSelectedPlanId}
      >
        <header className="sticky top-0 z-50 border-b border-rosie-100/70 bg-white/85 backdrop-blur-md print:hidden">
          <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-6">
              <Link
                href="/"
                className="shrink-0 text-xl font-semibold tracking-tight text-sage-700 sm:text-2xl"
              >
                Rosie<span className="text-rosie-500">Plan</span>
              </Link>
              <DashboardNav reviewCount={reviewCount} />
            </div>
            <LogoutButton />
          </nav>
          <div className="mx-auto max-w-6xl px-4 pb-3 sm:hidden sm:px-6 lg:px-8">
            <DashboardMobileNav reviewCount={reviewCount} />
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 lg:px-8 print:max-w-none print:px-0 print:py-0">
          {children}
        </main>
      </SpendingPlanProvider>
    </div>
  );
}
