/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import SetupGuideDialog from "@/components/setup-guide-dialog";
import { SetupGuideLauncher, SetupGuideRoot } from "@/components/setup-guide";
import {
  EMPTY_SETUP_SIGNALS,
  type SetupGuideSnapshot,
  type SetupSignals,
} from "@/lib/setup-guide/progress";
import { getSetupGuideStep } from "@/lib/setup-guide/steps";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  refresh.mockClear();
});

function snapshot(overrides: Partial<SetupGuideSnapshot> = {}): SetupGuideSnapshot {
  return {
    available: true,
    promptOnLogin: false,
    status: "dismissed",
    currentStep: "welcome",
    acknowledgedSteps: [],
    signals: EMPTY_SETUP_SIGNALS,
    autoOpen: false,
    ...overrides,
  };
}

describe("SetupGuideDialog", () => {
  const handlers = () => ({
    onNext: vi.fn(),
    onBack: vi.fn(),
    onSkipStep: vi.fn(),
    onDismiss: vi.fn(),
    onFinish: vi.fn(),
    onClose: vi.fn(),
    onGoToStep: vi.fn(),
    onVisitPage: vi.fn(),
  });

  function renderStep(
    stepId: SetupGuideSnapshot["currentStep"],
    signals: SetupSignals = EMPTY_SETUP_SIGNALS,
    acknowledgedSteps: string[] = [],
  ) {
    const props = handlers();
    render(
      <SetupGuideDialog
        step={getSetupGuideStep(stepId)}
        signals={signals}
        acknowledgedSteps={acknowledgedSteps}
        saveError={null}
        {...props}
      />,
    );
    return props;
  }

  it("traps tab and closes with Escape", async () => {
    const user = userEvent.setup();
    const props = renderStep("welcome");
    const dialog = screen.getByRole("dialog", { name: "Let's set up your plan" });
    expect(dialog).toHaveFocus();

    const close = screen.getByRole("button", { name: "Close setup guide" });
    const start = screen.getByRole("button", { name: "Start the tour" });
    start.focus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(start).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(props.onClose).toHaveBeenCalledOnce();
  });

  it("offers the budget pages and says which step this is", () => {
    renderStep("budget");
    expect(screen.getByText("Step 2 of 6")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Budget" })).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("link", { name: "Open Categories" })).toHaveAttribute(
      "href",
      "/dashboard/categories",
    );
    expect(screen.getByRole("button", { name: "Back" })).toBeEnabled();
  });

  it("shows an already-set-up note when a bank is linked", () => {
    renderStep("bank", { ...EMPTY_SETUP_SIGNALS, hasBank: true });
    expect(screen.getByText("Already set up")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Accounts" })).toHaveAttribute(
      "href",
      "/dashboard/accounts",
    );
  });
});

describe("SetupGuideRoot", () => {
  it("does not pop up for someone who is not prompted, and opens from Setup guide", async () => {
    const user = userEvent.setup();
    const persist = vi.fn().mockResolvedValue({});
    render(
      <SetupGuideRoot snapshot={snapshot()} persist={persist}>
        <SetupGuideLauncher />
      </SetupGuideRoot>,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Setup guide" }));
    expect(screen.getByRole("heading", { name: "Let's set up your plan" })).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
    await waitFor(() => {
      expect(persist).toHaveBeenCalledWith(
        expect.objectContaining({ status: "in_progress", currentStep: "welcome" }),
      );
    });
  });

  it("opens for a new person, then saves a pause when they close it", async () => {
    const user = userEvent.setup();
    const persist = vi.fn().mockResolvedValue({});
    render(
      <SetupGuideRoot
        snapshot={snapshot({
          promptOnLogin: true,
          status: "not_started",
          autoOpen: true,
        })}
        persist={persist}
      >
        <a href="/dashboard" data-setup-target="budget">
          Budget
        </a>
        <SetupGuideLauncher />
      </SetupGuideRoot>,
    );

    expect(screen.getByRole("heading", { name: "Let's set up your plan" })).toBeInTheDocument();
    await waitFor(() => {
      expect(persist).toHaveBeenCalledWith(
        expect.objectContaining({ status: "in_progress", currentStep: "welcome" }),
      );
    });

    await user.click(screen.getByRole("button", { name: "Start the tour" }));
    expect(screen.getByRole("heading", { name: "Add income and categories" })).toBeInTheDocument();
    expect(screen.getByText("Step 2 of 6")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Budget" })).toHaveClass("setup-guide-target");
    expect(screen.getByRole("link", { name: "Open Budget" })).not.toHaveClass("setup-guide-target");

    await user.click(screen.getByRole("link", { name: "Budget" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => {
      expect(persist).toHaveBeenCalledWith(
        expect.objectContaining({ status: "paused", currentStep: "budget" }),
      );
    });
  });

  it("explains the database file when the guide table is not there yet", async () => {
    const user = userEvent.setup();
    render(
      <SetupGuideRoot snapshot={snapshot({ available: false })} persist={vi.fn()}>
        <SetupGuideLauncher />
      </SetupGuideRoot>,
    );

    await user.click(screen.getByRole("button", { name: "Setup guide" }));
    expect(screen.getByText(/20261202210000_user_onboarding\.sql/)).toBeInTheDocument();
  });
});
