"use client";

import {
  isStepDataComplete,
  isStepSettled,
  setupGuideProgressLabel,
  type SetupSignals,
} from "@/lib/setup-guide/progress";
import {
  SETUP_GUIDE_STEPS,
  type SetupGuideStep,
  type SetupGuideStepId,
} from "@/lib/setup-guide/steps";
import Link from "next/link";
import { useEffect, useRef } from "react";

const primaryButtonClassName =
  "inline-flex w-full items-center justify-center rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 sm:w-auto";

const secondaryButtonClassName =
  "inline-flex w-full items-center justify-center rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50 sm:w-auto";

const footerSecondaryClassName =
  "inline-flex items-center justify-center rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50";

const footerQuietClassName =
  "inline-flex items-center justify-center rounded-full px-3 py-2 text-sm font-medium text-sage-600 transition-colors hover:bg-sage-50 hover:text-sage-700";

const footerPrimaryClassName =
  "inline-flex items-center justify-center rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

type SetupGuideDialogProps = {
  step: SetupGuideStep;
  signals: SetupSignals;
  acknowledgedSteps: readonly string[];
  saveError: string | null;
  onNext: () => void;
  onBack: () => void;
  onSkipStep: () => void;
  onDismiss: () => void;
  onFinish: () => void;
  onClose: () => void;
  onGoToStep: (stepId: SetupGuideStepId) => void;
  onVisitPage: () => void;
};

export default function SetupGuideDialog({
  step,
  signals,
  acknowledgedSteps,
  saveError,
  onNext,
  onBack,
  onSkipStep,
  onDismiss,
  onFinish,
  onClose,
  onGoToStep,
  onVisitPage,
}: SetupGuideDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const titleId = "setup-guide-title";
  const bodyId = "setup-guide-body";
  const isFirst = step.id === "welcome";
  const isLast = step.id === "help";
  const dataComplete = isStepDataComplete(step.id, signals);
  const progressLabel = setupGuideProgressLabel(step.id);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    dialog.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") {
        return;
      }

      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => !element.hasAttribute("disabled") && element.tabIndex !== -1,
      );
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    dialog.addEventListener("keydown", onKeyDown);
    return () => dialog.removeEventListener("keydown", onKeyDown);
  }, [step.id]);

  const continueGuide = () => {
    if (isLast) {
      onFinish();
      return;
    }
    onNext();
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      tabIndex={-1}
      data-setup-guide-dialog
      className="setup-guide-dialog rounded-2xl border border-sage-100 bg-white shadow-sm outline-none"
    >
      <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-rosie-500">{step.eyebrow}</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close setup guide"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xl leading-none text-sage-600 transition-colors hover:bg-sage-50"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium text-sage-600">{progressLabel}</p>
        {dataComplete && (
          <p className="rounded-full border border-sage-200 bg-sage-50 px-3 py-1 text-xs font-medium text-sage-700">
            Already set up
          </p>
        )}
      </div>

      <div
        className="mt-3"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={SETUP_GUIDE_STEPS.length}
        aria-valuenow={SETUP_GUIDE_STEPS.findIndex((entry) => entry.id === step.id) + 1}
        aria-label="Setup guide progress"
      >
        <ol className="flex items-center gap-2">
          {SETUP_GUIDE_STEPS.map((entry, index) => {
            const settled = isStepSettled(entry.id, signals, acknowledgedSteps);
            const current = entry.id === step.id;
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  aria-current={current ? "step" : undefined}
                  aria-label={
                    settled
                      ? `Step ${index + 1}, ${entry.title}, done`
                      : `Step ${index + 1}, ${entry.title}`
                  }
                  onClick={() => onGoToStep(entry.id)}
                  className="flex h-8 w-8 items-center justify-center"
                >
                  <span
                    className={`block h-2.5 rounded-full ${
                      current
                        ? "w-6 bg-rosie-500"
                        : settled
                          ? "w-2.5 bg-sage-500"
                          : "w-2.5 bg-sage-200"
                    }`}
                  />
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <h2 id={titleId} className="mt-4 text-2xl font-bold tracking-tight text-sage-700">
        {step.title}
      </h2>
      <p id={bodyId} className="mt-2 text-sm leading-relaxed text-sage-600 sm:text-base">
        {step.body}
      </p>

      {step.id === "savings-debt" && (
        <ul className="mt-4 space-y-2">
          <SignalLine done={signals.hasSavings} doneLabel="Savings account added" pendingLabel="No savings account yet" />
          <SignalLine done={signals.hasDebt} doneLabel="Debt added" pendingLabel="No debt added yet" />
        </ul>
      )}

      {step.actions.length > 0 && (
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {step.actions.map((action, index) => (
            <Link
              key={action.href}
              href={action.href}
              onClick={onVisitPage}
              className={index === 0 ? primaryButtonClassName : secondaryButtonClassName}
            >
              {action.label}
            </Link>
          ))}
        </div>
      )}

      </div>

      <div className="shrink-0 border-t border-sage-100 px-5 py-4 sm:px-6">
        {step.actions.length > 0 && (
          <p className="mb-3 text-xs leading-relaxed text-sage-500">
            Opening a page saves your place and closes this for now.
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {!isFirst && (
              <button type="button" onClick={onBack} className={footerSecondaryClassName}>
                Back
              </button>
            )}
            {isFirst ? (
              <button type="button" onClick={onDismiss} className={footerQuietClassName}>
                Skip setup
              </button>
            ) : (
              !isLast && (
                <button type="button" onClick={onSkipStep} className={footerQuietClassName}>
                  Skip this step
                </button>
              )
            )}
          </div>
          <button
            type="button"
            onClick={continueGuide}
            className={step.actions.length === 0 ? footerPrimaryClassName : footerSecondaryClassName}
          >
            {isFirst ? "Start the tour" : isLast ? "Done" : "Next"}
          </button>
        </div>
        {saveError && (
          <p role="alert" className="mt-3 text-sm text-rosie-600">
            {saveError}
          </p>
        )}
      </div>
    </div>
  );
}

function SignalLine({
  done,
  doneLabel,
  pendingLabel,
}: {
  done: boolean;
  doneLabel: string;
  pendingLabel: string;
}) {
  return (
    <li
      className={`rounded-xl border px-3 py-2 text-sm ${
        done
          ? "border-sage-200 bg-sage-50 text-sage-700"
          : "border-sage-100 bg-cream text-sage-600"
      }`}
    >
      {done ? doneLabel : pendingLabel}
    </li>
  );
}

export function SetupGuideUnavailableDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    dialog.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") {
        return;
      }
      event.preventDefault();
      dialog.querySelector<HTMLElement>("button")?.focus();
    };

    dialog.addEventListener("keydown", onKeyDown);
    return () => dialog.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-guide-unavailable-title"
      tabIndex={-1}
      data-setup-guide-dialog
      className="setup-guide-dialog rounded-2xl border border-sage-100 bg-white p-5 shadow-sm outline-none sm:p-6"
    >
      <h2 id="setup-guide-unavailable-title" className="text-2xl font-bold text-sage-700">
        The setup guide needs a database update
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-sage-600 sm:text-base">
        Run this file in the Supabase SQL Editor, then refresh the page:
      </p>
      <p className="mt-3 break-all rounded-xl border border-sage-100 bg-cream px-3 py-2 font-mono text-xs text-sage-700">
        supabase/migrations/20261202210000_user_onboarding.sql
      </p>
      <div className="mt-5 flex justify-end">
        <button type="button" onClick={onClose} className={primaryButtonClassName}>
          Close
        </button>
      </div>
    </div>
  );
}
