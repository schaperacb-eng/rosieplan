"use client";

import { upsertSpendingPlanAction } from "@/app/dashboard/spending-plan/actions";
import { getPrimaryActivePlanForPace } from "@/lib/spending-plan/budget-ledger";
import { computeSpendingPlanMetrics, roundPace } from "@/lib/spending-plan/utils";
import type {
  SpendingPlanFormValues,
  SpendingPlanView,
} from "@/lib/types/spending-plan-ui";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type SpendingPlanContextValue = {
  plans: SpendingPlanView[];
  selectedPlanId: string;
  selectedPlan: SpendingPlanView | null;
  selectPlan: (planId: string) => void;
  upsertPlan: (values: SpendingPlanFormValues, planId?: string) => Promise<string | undefined>;
  primaryTodaysPace: number;
  saveError: string | null;
};

const SpendingPlanContext = createContext<SpendingPlanContextValue | null>(null);

export function createCategoryId(): string {
  return crypto.randomUUID();
}

export function SpendingPlanProvider({
  children,
  initialPlans,
  initialSelectedPlanId,
}: {
  children: ReactNode;
  initialPlans: SpendingPlanView[];
  initialSelectedPlanId: string | null;
}) {
  const router = useRouter();
  const plans = initialPlans;
  const [selectedPlanId, setSelectedPlanId] = useState(
    initialSelectedPlanId ?? initialPlans[0]?.id ?? "",
  );
  const [saveError, setSaveError] = useState<string | null>(null);

  const selectedPlan = useMemo(
    () => plans.find((plan) => plan.id === selectedPlanId) ?? null,
    [plans, selectedPlanId],
  );

  const primaryTodaysPace = useMemo(() => {
    const primary = getPrimaryActivePlanForPace(plans);
    if (!primary) {
      return 0;
    }

    return roundPace(computeSpendingPlanMetrics(primary).currentDailyPace);
  }, [plans]);

  const selectPlan = useCallback((planId: string) => {
    setSelectedPlanId(planId);
  }, []);

  const upsertPlan = useCallback(
    async (values: SpendingPlanFormValues, planId?: string) => {
      setSaveError(null);
      const result = await upsertSpendingPlanAction(values, planId);
      if (result.error) {
        setSaveError(result.error);
        return undefined;
      }

      router.refresh();
      if (result.planId) {
        setSelectedPlanId(result.planId);
      }

      return result.planId;
    },
    [router],
  );

  const value = useMemo(
    (): SpendingPlanContextValue => ({
      plans,
      selectedPlanId,
      selectedPlan,
      selectPlan,
      upsertPlan,
      primaryTodaysPace,
      saveError,
    }),
    [plans, selectedPlanId, selectedPlan, selectPlan, upsertPlan, primaryTodaysPace, saveError],
  );

  return (
    <SpendingPlanContext.Provider value={value}>{children}</SpendingPlanContext.Provider>
  );
}

export function useSpendingPlan(): SpendingPlanContextValue {
  const context = useContext(SpendingPlanContext);
  if (!context) {
    throw new Error("useSpendingPlan must be used within SpendingPlanProvider");
  }
  return context;
}
