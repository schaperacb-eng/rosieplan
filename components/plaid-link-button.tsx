"use client";

import { useEffect, useRef, useState } from "react";
import { usePlaidLink, type PlaidLinkOnSuccessMetadata } from "react-plaid-link";

const openedTokens = new Set<string>();

const primaryButtonClassName =
  "rounded-full bg-rosie-500 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rosie-600 disabled:cursor-not-allowed disabled:opacity-60";

type PlaidLinkButtonProps = {
  onConnected: () => void;
};

type Phase = "idle" | "loading-token" | "linking" | "saving";

async function readError(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === "string" && body.error.trim() ? body.error : fallback;
}

export default function PlaidLinkButton({ onConnected }: PlaidLinkButtonProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const handingOff = useRef(false);

  async function handleSuccess(publicToken: string, metadata: PlaidLinkOnSuccessMetadata) {
    handingOff.current = true;
    setLinkToken(null);
    setPhase("saving");
    setError(null);
    try {
      const response = await fetch("/api/plaid/exchange-public-token", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          public_token: publicToken,
          institution: metadata.institution
            ? {
                name: metadata.institution.name,
                institution_id: metadata.institution.institution_id,
              }
            : null,
        }),
      });
      if (!response.ok) {
        setError(await readError(response, "The bank connection could not be saved."));
        setPhase("idle");
        return;
      }
      setPhase("idle");
      onConnected();
    } catch {
      setError("The bank connection could not be saved.");
      setPhase("idle");
    }
  }

  const { open, ready, error: linkError } = usePlaidLink({
    token: linkToken,
    onSuccess: (publicToken, metadata) => {
      if (!publicToken) {
        setError("Plaid did not return a public token.");
        setLinkToken(null);
        setPhase("idle");
        return;
      }
      void handleSuccess(publicToken, metadata);
    },
    onExit: (linkExitError) => {
      if (handingOff.current) {
        return;
      }
      setLinkToken(null);
      setPhase("idle");
      if (linkExitError) {
        setError(
          linkExitError.display_message || linkExitError.error_message || "Bank linking was cancelled.",
        );
      }
    },
  });

  useEffect(() => {
    if (linkError || !linkToken || !ready || phase !== "linking") {
      return;
    }
    if (openedTokens.has(linkToken)) {
      return;
    }
    openedTokens.add(linkToken);
    open();
  }, [linkToken, ready, open, phase, linkError]);

  const linkFailed = Boolean(linkError);
  const buttonLabel = linkFailed
    ? "Connect a bank"
    : phase === "loading-token"
      ? "Starting…"
      : phase === "linking"
        ? "Waiting for Plaid…"
        : phase === "saving"
          ? "Saving connection…"
          : "Connect a bank";

  const start = async () => {
    handingOff.current = false;
    setError(null);
    setPhase("loading-token");
    try {
      const response = await fetch("/api/plaid/link-token", {
        method: "POST",
        credentials: "same-origin",
      });
      const body = (await response.json().catch(() => null)) as {
        link_token?: unknown;
        error?: unknown;
      } | null;
      if (!response.ok || typeof body?.link_token !== "string") {
        setError(typeof body?.error === "string" ? body.error : "Could not start bank connection.");
        setPhase("idle");
        return;
      }
      setLinkToken(body.link_token);
      setPhase("linking");
    } catch {
      setError("Could not start bank connection.");
      setPhase("idle");
    }
  };

  return (
    <div className="flex flex-col items-start gap-3">
      <button
        type="button"
        className={primaryButtonClassName}
        onClick={start}
        disabled={phase !== "idle" && !linkFailed}
        aria-busy={phase !== "idle" && !linkFailed}
      >
        {buttonLabel}
      </button>
      {(error || linkFailed) && (
        <p className="rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-600" role="alert">
          {error ?? "Plaid Link could not be opened."}
        </p>
      )}
    </div>
  );
}
