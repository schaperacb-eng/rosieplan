"use client";

import { saveSetupGuideState, type SetupGuideSaveInput } from "@/app/dashboard/setup-guide/actions";
import SetupGuideDialog, { SetupGuideUnavailableDialog } from "@/components/setup-guide-dialog";
import { applySetupHighlight, measureGuideChrome } from "@/lib/setup-guide/highlight";
import {
  initialSetupGuideView,
  reduceSetupGuide,
  type SetupGuideAction,
  type SetupGuideSnapshot,
  type SetupGuideView,
} from "@/lib/setup-guide/progress";
import { getSetupGuideStep } from "@/lib/setup-guide/steps";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type PersistSetupGuide = (input: SetupGuideSaveInput) => Promise<{ error?: string }>;

type SetupGuideContextValue = {
  openGuide: () => void;
};

const SetupGuideContext = createContext<SetupGuideContextValue | null>(null);

export function useSetupGuide(): SetupGuideContextValue {
  const value = useContext(SetupGuideContext);
  if (!value) {
    throw new Error("Setup guide controls must render inside the dashboard frame.");
  }
  return value;
}

type SetupGuideRootProps = {
  snapshot: SetupGuideSnapshot;
  persist?: PersistSetupGuide;
  children: ReactNode;
};

export function SetupGuideRoot({
  snapshot,
  persist = saveSetupGuideState,
  children,
}: SetupGuideRootProps) {
  const router = useRouter();
  const [view, setView] = useState<SetupGuideView>(() => initialSetupGuideView(snapshot));
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showUnavailable, setShowUnavailable] = useState(false);
  const viewRef = useRef(view);
  const requestId = useRef(0);
  const didPersistInitial = useRef(false);
  const wasOpen = useRef(false);
  const restoreFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    viewRef.current = view;
  });

  const write = (next: SetupGuideView) => {
    if (!snapshot.available) {
      return;
    }
    const id = ++requestId.current;
    void persist({
      status: next.status,
      currentStep: next.currentStep,
      acknowledgedSteps: next.acknowledgedSteps,
    })
      .then((result) => {
        if (requestId.current !== id) {
          return;
        }
        setSaveError(result?.error ?? null);
      })
      .catch(() => {
        if (requestId.current !== id) {
          return;
        }
        setSaveError("Your place in the setup guide could not be saved.");
      });
  };

  const commit = (action: SetupGuideAction) => {
    const next = reduceSetupGuide(viewRef.current, action);
    if (next === viewRef.current) {
      return;
    }
    viewRef.current = next;
    setView(next);
    write(next);
  };

  useEffect(() => {
    if (didPersistInitial.current || !snapshot.available || !snapshot.autoOpen) {
      return;
    }
    if (snapshot.status !== "not_started") {
      return;
    }
    didPersistInitial.current = true;
    write(viewRef.current);
    // Persist the promoted in_progress status once, when a new person is shown the guide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.autoOpen, snapshot.available, snapshot.status]);

  useEffect(() => {
    if (!view.open) {
      if (!wasOpen.current) {
        return;
      }
      wasOpen.current = false;
      document.documentElement.style.removeProperty("--setup-guide-header-bottom");
      document.documentElement.style.removeProperty("--setup-guide-obstruction");
      restoreFocus.current?.focus();
      return;
    }

    wasOpen.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const step = getSetupGuideStep(view.currentStep);
    const clearHighlight = applySetupHighlight(document, step.highlights);
    const { headerBottom, obstruction } = measureGuideChrome(document);
    document.documentElement.style.setProperty("--setup-guide-header-bottom", `${headerBottom}px`);
    document.documentElement.style.setProperty("--setup-guide-obstruction", `${obstruction}px`);

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const link = target.closest("a.setup-guide-target");
      if (!link || link.closest("[data-setup-guide-dialog]")) {
        return;
      }
      commit({ type: "pause" });
    };

    document.addEventListener("click", onPointerDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      clearHighlight();
      document.removeEventListener("click", onPointerDown);
    };
    // commit reads the latest view from a ref. Re-run only when the open step changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.open, view.currentStep]);

  const openGuide = () => {
    restoreFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!snapshot.available) {
      setShowUnavailable(true);
      return;
    }
    setShowUnavailable(false);
    router.refresh();
    commit({ type: "open" });
  };

  const guideOpen = snapshot.available ? view.open : showUnavailable;
  const guide = !snapshot.available ? (
    <SetupGuideUnavailableDialog onClose={() => setShowUnavailable(false)} />
  ) : (
    <SetupGuideDialog
      step={getSetupGuideStep(view.currentStep)}
      signals={snapshot.signals}
      acknowledgedSteps={view.acknowledgedSteps}
      saveError={saveError}
      onNext={() => commit({ type: "next" })}
      onBack={() => commit({ type: "back" })}
      onSkipStep={() => commit({ type: "skip-step" })}
      onDismiss={() => commit({ type: "dismiss" })}
      onFinish={() => commit({ type: "finish" })}
      onClose={() => commit({ type: "pause" })}
      onGoToStep={(stepId) => commit({ type: "go-to", stepId })}
      onVisitPage={() => commit({ type: "pause" })}
    />
  );

  return (
    <SetupGuideContext.Provider value={{ openGuide }}>
      {children}
      {guideOpen ? (
        <>
          <div className="setup-guide-backdrop" />
          {guide}
        </>
      ) : null}
    </SetupGuideContext.Provider>
  );
}

export function SetupGuideLauncher() {
  const { openGuide } = useSetupGuide();

  return (
    <button
      type="button"
      onClick={openGuide}
      data-setup-guide-launcher
      className="whitespace-nowrap rounded-full px-2.5 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50 sm:px-4"
    >
      Setup guide
    </button>
  );
}
