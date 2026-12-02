"use client";

import DashboardNav, { DashboardMobileNav } from "@/components/dashboard-nav";
import LogoutButton from "@/components/logout-button";
import { SetupGuideLauncher, SetupGuideRoot } from "@/components/setup-guide";
import type { SetupGuideSnapshot } from "@/lib/setup-guide/progress";
import type { SetupGuideSaveInput } from "@/app/dashboard/setup-guide/actions";
import Link from "next/link";
import type { ReactNode } from "react";

type DashboardFrameProps = {
  snapshot: SetupGuideSnapshot;
  persist?: (input: SetupGuideSaveInput) => Promise<{ error?: string }>;
  children: ReactNode;
};

export default function DashboardFrame({ snapshot, persist, children }: DashboardFrameProps) {
  return (
    <SetupGuideRoot snapshot={snapshot} persist={persist}>
      <header
        data-dashboard-header
        className="sticky top-0 z-50 border-b border-rosie-100/70 bg-white/85 backdrop-blur-md print:hidden"
      >
        <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3 sm:gap-6">
            <Link
              href="/"
              className="shrink-0 text-xl font-semibold tracking-tight text-sage-700 sm:text-2xl"
            >
              Rosie<span className="text-rosie-500">Plan</span>
            </Link>
            <DashboardNav />
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <SetupGuideLauncher />
            <LogoutButton />
          </div>
        </nav>
        <div className="mx-auto max-w-6xl px-4 pb-3 sm:hidden sm:px-6 lg:px-8">
          <DashboardMobileNav />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 lg:px-8 print:max-w-none print:px-0 print:py-0">
        {children}
      </main>
    </SetupGuideRoot>
  );
}
