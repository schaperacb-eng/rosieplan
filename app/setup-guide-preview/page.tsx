import SetupGuidePreview from "@/app/setup-guide-preview/preview";
import { EMPTY_SETUP_SIGNALS, type SetupSignals } from "@/lib/setup-guide/progress";
import { isSetupGuideStepId } from "@/lib/setup-guide/steps";
import { notFound } from "next/navigation";

type PreviewSearchParams = {
  step?: string;
  income?: string;
  category?: string;
  bank?: string;
  transactions?: string;
  savings?: string;
  debt?: string;
};

export default async function SetupGuidePreviewPage({
  searchParams,
}: {
  searchParams: Promise<PreviewSearchParams>;
}) {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  const params = await searchParams;
  const step = params.step && isSetupGuideStepId(params.step) ? params.step : "welcome";
  const on = (value: string | undefined) => value === "1";
  const signals: SetupSignals = {
    ...EMPTY_SETUP_SIGNALS,
    hasIncome: on(params.income),
    hasCategory: on(params.category),
    hasBank: on(params.bank),
    hasTransactions: on(params.transactions),
    hasSavings: on(params.savings),
    hasDebt: on(params.debt),
  };

  return <SetupGuidePreview step={step} signals={signals} />;
}
