"use client";

import DashboardFrame from "@/components/dashboard-frame";
import {
  EMPTY_SETUP_SIGNALS,
  type SetupGuideSnapshot,
  type SetupSignals,
} from "@/lib/setup-guide/progress";
import type { SetupGuideStepId } from "@/lib/setup-guide/steps";

type SetupGuidePreviewProps = {
  step: SetupGuideStepId;
  signals?: SetupSignals;
};

export default function SetupGuidePreview({
  step,
  signals = EMPTY_SETUP_SIGNALS,
}: SetupGuidePreviewProps) {
  const snapshot: SetupGuideSnapshot = {
    available: true,
    promptOnLogin: true,
    status: "in_progress",
    currentStep: step,
    acknowledgedSteps: [],
    signals,
    autoOpen: true,
  };

  return (
    <div className="flex min-h-full flex-col bg-cream">
      <DashboardFrame snapshot={snapshot} persist={async () => ({})}>
        <section className="rounded-2xl border border-sage-100 bg-white p-6 shadow-sm sm:p-8">
          <p className="text-sm font-medium text-rosie-500">Monthly ledger</p>
          <h1 className="mt-1 text-3xl font-bold text-sage-700">Your budget</h1>
          <p className="mt-2 max-w-xl text-sage-600">
            Sample page for the setup guide. Signed-in people see this same guide over their real
            budget.
          </p>
        </section>
      </DashboardFrame>
    </div>
  );
}
