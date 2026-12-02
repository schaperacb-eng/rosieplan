import DashboardNav from "@/components/dashboard-nav";
import LogoutButton from "@/components/logout-button";
import MobileTabBar from "@/components/mobile-tab-bar";
import Link from "next/link";

export default function DashboardShell({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-full min-w-0 max-w-full flex-col bg-cream">
      <header className="pt-safe sticky top-0 z-50 border-b border-rosie-100/70 bg-white/85 backdrop-blur-md print:hidden">
        <nav className="safe-inline mx-auto flex h-16 max-w-6xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-6">
            <Link
              href="/dashboard/home"
              className="shrink truncate text-xl font-semibold tracking-tight text-sage-700 sm:hidden"
            >
              Rosie<span className="text-rosie-500">Plan</span>
            </Link>
            <Link
              href="/"
              className="hidden shrink-0 text-xl font-semibold tracking-tight text-sage-700 sm:inline sm:text-2xl"
            >
              Rosie<span className="text-rosie-500">Plan</span>
            </Link>
            <DashboardNav />
          </div>
          <LogoutButton />
        </nav>
      </header>

      <main className="safe-inline mx-auto w-full min-w-0 max-w-6xl flex-1 overflow-x-clip pt-6 pb-[calc(var(--dashboard-mobile-nav-height)+1.5rem)] sm:py-10 print:max-w-none print:overflow-visible print:px-0 print:py-0">
        {children}
      </main>

      <MobileTabBar />
    </div>
  );
}
