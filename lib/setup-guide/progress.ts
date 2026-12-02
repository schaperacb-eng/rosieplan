import {
  getSetupGuideStep,
  isSetupGuideStepId,
  SETUP_GUIDE_STEP_IDS,
  setupGuideStepIndex,
  type SetupGuideStepId,
} from "@/lib/setup-guide/steps";

export const SETUP_GUIDE_STATUSES = [
  "not_started",
  "in_progress",
  "paused",
  "completed",
  "dismissed",
] as const;

export type SetupGuideStatus = (typeof SETUP_GUIDE_STATUSES)[number];

export type SetupSignals = {
  hasIncome: boolean;
  hasCategory: boolean;
  hasBank: boolean;
  hasTransactions: boolean;
  hasSavings: boolean;
  hasDebt: boolean;
};

export type OnboardingRow = {
  promptOnLogin: boolean;
  status: SetupGuideStatus;
  currentStep: string;
  acknowledgedSteps: string[];
};

export type SetupGuideSnapshot = {
  available: boolean;
  promptOnLogin: boolean;
  status: SetupGuideStatus;
  currentStep: SetupGuideStepId;
  acknowledgedSteps: SetupGuideStepId[];
  signals: SetupSignals;
  autoOpen: boolean;
};

export type SetupGuideView = {
  open: boolean;
  status: SetupGuideStatus;
  currentStep: SetupGuideStepId;
  acknowledgedSteps: SetupGuideStepId[];
};

export type SetupGuideAction =
  | { type: "open" }
  | { type: "pause" }
  | { type: "dismiss" }
  | { type: "back" }
  | { type: "next" }
  | { type: "skip-step" }
  | { type: "finish" }
  | { type: "go-to"; stepId: string };

export const EMPTY_SETUP_SIGNALS: SetupSignals = {
  hasIncome: false,
  hasCategory: false,
  hasBank: false,
  hasTransactions: false,
  hasSavings: false,
  hasDebt: false,
};

export function isSetupGuideStatus(value: string): value is SetupGuideStatus {
  return (SETUP_GUIDE_STATUSES as readonly string[]).includes(value);
}

export function emptySetupGuideSnapshot(): SetupGuideSnapshot {
  return {
    available: false,
    promptOnLogin: false,
    status: "dismissed",
    currentStep: "welcome",
    acknowledgedSteps: [],
    signals: EMPTY_SETUP_SIGNALS,
    autoOpen: false,
  };
}

export function shouldAutoOpen(
  row: { promptOnLogin: boolean; status: SetupGuideStatus } | null,
): boolean {
  if (!row?.promptOnLogin) {
    return false;
  }
  return row.status === "not_started" || row.status === "in_progress";
}

export function normalizeAcknowledgedSteps(value: unknown): SetupGuideStepId[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const steps: SetupGuideStepId[] = [];
  for (const entry of value) {
    if (typeof entry === "string" && isSetupGuideStepId(entry) && !steps.includes(entry)) {
      steps.push(entry);
    }
  }
  return steps;
}

export function toSetupGuideSnapshot(
  row: OnboardingRow | null,
  signals: SetupSignals,
  available: boolean,
): SetupGuideSnapshot {
  if (!available) {
    return { ...emptySetupGuideSnapshot(), signals };
  }

  if (!row) {
    return {
      available: true,
      promptOnLogin: false,
      status: "not_started",
      currentStep: "welcome",
      acknowledgedSteps: [],
      signals,
      autoOpen: false,
    };
  }

  const status = isSetupGuideStatus(row.status) ? row.status : "not_started";
  const currentStep = isSetupGuideStepId(row.currentStep) ? row.currentStep : "welcome";
  const acknowledgedSteps = normalizeAcknowledgedSteps(row.acknowledgedSteps);

  return {
    available: true,
    promptOnLogin: row.promptOnLogin,
    status,
    currentStep,
    acknowledgedSteps,
    signals,
    autoOpen: shouldAutoOpen({ promptOnLogin: row.promptOnLogin, status }),
  };
}

export function isBudgetStepComplete(signals: SetupSignals): boolean {
  return signals.hasIncome && signals.hasCategory;
}

export function isSavingsDebtStepComplete(signals: SetupSignals): boolean {
  return signals.hasSavings && signals.hasDebt;
}

/** True when the underlying records exist. Welcome and help have no records of their own. */
export function isStepDataComplete(stepId: string, signals: SetupSignals): boolean {
  switch (stepId) {
    case "budget":
      return isBudgetStepComplete(signals);
    case "bank":
      return signals.hasBank;
    case "transactions":
      return signals.hasTransactions;
    case "savings-debt":
      return isSavingsDebtStepComplete(signals);
    default:
      return false;
  }
}

/** A step is settled once its data exists, or the person has moved past it. */
export function isStepSettled(
  stepId: string,
  signals: SetupSignals,
  acknowledgedSteps: readonly string[],
): boolean {
  if (stepId === "welcome" || stepId === "help") {
    return acknowledgedSteps.includes(stepId);
  }
  return isStepDataComplete(stepId, signals) || acknowledgedSteps.includes(stepId);
}

export function initialSetupGuideView(snapshot: SetupGuideSnapshot): SetupGuideView {
  const open = snapshot.available && snapshot.autoOpen;
  return {
    open,
    status: open && snapshot.status === "not_started" ? "in_progress" : snapshot.status,
    currentStep: snapshot.currentStep,
    acknowledgedSteps: snapshot.acknowledgedSteps,
  };
}

function acknowledge(
  steps: readonly SetupGuideStepId[],
  stepId: SetupGuideStepId,
): SetupGuideStepId[] {
  return steps.includes(stepId) ? [...steps] : [...steps, stepId];
}

export function reduceSetupGuide(
  view: SetupGuideView,
  action: SetupGuideAction,
): SetupGuideView {
  switch (action.type) {
    case "open":
      return {
        ...view,
        open: true,
        status: "in_progress",
        currentStep: view.status === "completed" ? "welcome" : view.currentStep,
      };
    case "pause":
      if (!view.open) {
        return view;
      }
      if (view.status === "completed" || view.status === "dismissed") {
        return { ...view, open: false };
      }
      return { ...view, open: false, status: "paused" };
    case "dismiss":
      return { ...view, open: false, status: "dismissed" };
    case "back": {
      const index = setupGuideStepIndex(view.currentStep);
      if (index === 0) {
        return view;
      }
      return {
        ...view,
        open: true,
        status: "in_progress",
        currentStep: SETUP_GUIDE_STEP_IDS[index - 1],
      };
    }
    case "go-to": {
      if (!isSetupGuideStepId(action.stepId) || action.stepId === view.currentStep) {
        return view;
      }
      return {
        ...view,
        open: true,
        status: "in_progress",
        currentStep: action.stepId,
      };
    }
    case "next":
    case "skip-step":
    case "finish": {
      const acknowledgedSteps = acknowledge(view.acknowledgedSteps, view.currentStep);
      const index = setupGuideStepIndex(view.currentStep);
      const isLast = index >= SETUP_GUIDE_STEP_IDS.length - 1;
      if (action.type === "finish" || isLast) {
        return {
          open: false,
          status: "completed",
          currentStep: view.currentStep,
          acknowledgedSteps,
        };
      }
      return {
        open: true,
        status: "in_progress",
        currentStep: SETUP_GUIDE_STEP_IDS[index + 1],
        acknowledgedSteps,
      };
    }
    default:
      return view;
  }
}

export function setupGuideProgressLabel(stepId: string): string {
  const step = getSetupGuideStep(stepId);
  const index = setupGuideStepIndex(step.id);
  return `Step ${index + 1} of ${SETUP_GUIDE_STEP_IDS.length}`;
}
