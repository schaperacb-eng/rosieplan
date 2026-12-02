import { describe, expect, it } from "vitest";
import {
  EMPTY_SETUP_SIGNALS,
  initialSetupGuideView,
  isStepDataComplete,
  isStepSettled,
  reduceSetupGuide,
  shouldAutoOpen,
  toSetupGuideSnapshot,
  type SetupGuideView,
  type SetupSignals,
} from "@/lib/setup-guide/progress";

const signals = (overrides: Partial<SetupSignals> = {}): SetupSignals => ({
  ...EMPTY_SETUP_SIGNALS,
  ...overrides,
});

const view = (overrides: Partial<SetupGuideView> = {}): SetupGuideView => ({
  open: true,
  status: "in_progress",
  currentStep: "welcome",
  acknowledgedSteps: [],
  ...overrides,
});

describe("shouldAutoOpen", () => {
  it("opens for a new person who has not closed the guide", () => {
    expect(shouldAutoOpen({ promptOnLogin: true, status: "not_started" })).toBe(true);
    expect(shouldAutoOpen({ promptOnLogin: true, status: "in_progress" })).toBe(true);
  });

  it("stays closed after they leave, skip, or finish, and for existing people", () => {
    expect(shouldAutoOpen({ promptOnLogin: true, status: "paused" })).toBe(false);
    expect(shouldAutoOpen({ promptOnLogin: true, status: "dismissed" })).toBe(false);
    expect(shouldAutoOpen({ promptOnLogin: true, status: "completed" })).toBe(false);
    expect(shouldAutoOpen({ promptOnLogin: false, status: "not_started" })).toBe(false);
    expect(shouldAutoOpen(null)).toBe(false);
  });
});

describe("toSetupGuideSnapshot", () => {
  it("does not prompt when the table is missing or the person has no row", () => {
    expect(toSetupGuideSnapshot(null, signals(), false).autoOpen).toBe(false);
    expect(toSetupGuideSnapshot(null, signals(), false).available).toBe(false);
    expect(toSetupGuideSnapshot(null, signals(), true).autoOpen).toBe(false);
    expect(toSetupGuideSnapshot(null, signals(), true).available).toBe(true);
  });

  it("prompts a new account and remembers an existing account was dismissed", () => {
    const prompted = toSetupGuideSnapshot(
      {
        promptOnLogin: true,
        status: "not_started",
        currentStep: "budget",
        acknowledgedSteps: ["welcome", "nope"],
      },
      signals({ hasBank: true }),
      true,
    );
    expect(prompted.autoOpen).toBe(true);
    expect(prompted.currentStep).toBe("budget");
    expect(prompted.acknowledgedSteps).toEqual(["welcome"]);
    expect(prompted.signals.hasBank).toBe(true);

    const existing = toSetupGuideSnapshot(
      {
        promptOnLogin: false,
        status: "dismissed",
        currentStep: "welcome",
        acknowledgedSteps: [],
      },
      signals(),
      true,
    );
    expect(existing.autoOpen).toBe(false);
    expect(existing.status).toBe("dismissed");
  });
});

describe("step completion", () => {
  it("marks the budget step from income and categories", () => {
    expect(isStepDataComplete("budget", signals({ hasIncome: true }))).toBe(false);
    expect(isStepDataComplete("budget", signals({ hasCategory: true }))).toBe(false);
    expect(
      isStepDataComplete("budget", signals({ hasIncome: true, hasCategory: true })),
    ).toBe(true);
  });

  it("marks a linked bank and imported transactions on their own", () => {
    expect(isStepDataComplete("bank", signals({ hasBank: true }))).toBe(true);
    expect(isStepDataComplete("transactions", signals())).toBe(false);
    expect(isStepDataComplete("transactions", signals({ hasTransactions: true }))).toBe(true);
  });

  it("keeps savings and debt separate until both exist", () => {
    expect(isStepDataComplete("savings-debt", signals({ hasSavings: true }))).toBe(false);
    expect(
      isStepDataComplete("savings-debt", signals({ hasSavings: true, hasDebt: true })),
    ).toBe(true);
  });

  it("settles welcome only after the person moves on", () => {
    expect(isStepSettled("welcome", signals(), [])).toBe(false);
    expect(isStepSettled("welcome", signals(), ["welcome"])).toBe(true);
    expect(isStepSettled("bank", signals({ hasBank: true }), [])).toBe(true);
  });
});

describe("reduceSetupGuide", () => {
  it("walks forward, back, and skips a step without losing the place", () => {
    const started = reduceSetupGuide(view(), { type: "next" });
    expect(started.currentStep).toBe("budget");
    expect(started.acknowledgedSteps).toEqual(["welcome"]);
    expect(started.status).toBe("in_progress");

    const skipped = reduceSetupGuide(started, { type: "skip-step" });
    expect(skipped.currentStep).toBe("bank");
    expect(skipped.acknowledgedSteps).toEqual(["welcome", "budget"]);

    const back = reduceSetupGuide(skipped, { type: "back" });
    expect(back.currentStep).toBe("budget");
    expect(back.open).toBe(true);
  });

  it("closes on pause and dismiss, and finishes on the last step", () => {
    const paused = reduceSetupGuide(view({ currentStep: "bank" }), { type: "pause" });
    expect(paused.open).toBe(false);
    expect(paused.status).toBe("paused");
    expect(paused.currentStep).toBe("bank");

    const dismissed = reduceSetupGuide(view(), { type: "dismiss" });
    expect(dismissed.open).toBe(false);
    expect(dismissed.status).toBe("dismissed");

    const done = reduceSetupGuide(view({ currentStep: "help" }), { type: "finish" });
    expect(done.open).toBe(false);
    expect(done.status).toBe("completed");
    expect(done.acknowledgedSteps).toEqual(["help"]);
  });

  it("reopens a finished guide at the welcome step and resumes a paused one", () => {
    const replay = reduceSetupGuide(
      view({ open: false, status: "completed", currentStep: "help" }),
      { type: "open" },
    );
    expect(replay.open).toBe(true);
    expect(replay.currentStep).toBe("welcome");

    const resumed = reduceSetupGuide(
      view({ open: false, status: "paused", currentStep: "transactions" }),
      { type: "open" },
    );
    expect(resumed.currentStep).toBe("transactions");
    expect(resumed.status).toBe("in_progress");
  });

  it("starts a new person on the guide without marking them finished", () => {
    const initial = initialSetupGuideView(
      toSetupGuideSnapshot(
        {
          promptOnLogin: true,
          status: "not_started",
          currentStep: "welcome",
          acknowledgedSteps: [],
        },
        signals(),
        true,
      ),
    );
    expect(initial.open).toBe(true);
    expect(initial.status).toBe("in_progress");
  });
});
