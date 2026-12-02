"use client";

import { SpendingPlanProvider } from "@/lib/spending-plan/spending-plan-context";
import { TransactionsInboxProvider } from "@/lib/transactions-inbox/inbox-context";
import type { SpendingPlanView } from "@/lib/types/spending-plan-ui";

export default function DashboardInboxProvider({
  children,
  initialPlans,
  initialSelectedPlanId,
}: {
  children: React.ReactNode;
  initialPlans: SpendingPlanView[];
  initialSelectedPlanId: string | null;
}) {
  return (
    <TransactionsInboxProvider>
      <SpendingPlanProvider
        initialPlans={initialPlans}
        initialSelectedPlanId={initialSelectedPlanId}
      >
        {children}
      </SpendingPlanProvider>
    </TransactionsInboxProvider>
  );
}
