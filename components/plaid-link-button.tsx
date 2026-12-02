"use client";

import { useEffect, useRef, useState } from "react";
import { usePlaidLink, type PlaidLinkOnSuccessMetadata } from "react-plaid-link";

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

function PlaidLinkOpen({
  token,
  onSuccess,
  onExit,
}: {
  token: string;
  onSuccess: (publicToken: string, metadata: PlaidLinkOnSuccessMetadata) => void;
  onExit: (message: string | null) => void;
}) {
  const opened = useRef(false);
  const { open, ready, error } = usePlaidLink({
    token,
    onSuccess: (publicToken, metadata) => {
      if (!publicToken) {
        onExit("Plaid did not return a public token.");
        return;
      }
      onSuccess(publicToken, metadata);
    },
    onExit: (linkError) => {
      if (linkError) {
        onExit(linkError.display_message || linkError.error_message || "Bank linking was cancelled.");
        return;
      }
      onExit(null);
    },
  });

  useEffect(() => {
    if (error) {
      onExit("Plaid Link could not be opened.");
      return;
    }
    if (ready && !opened.current) {
      opened.current = true;
      open();
    }
  }, [ready, open, error, onExit]);

  return null;
}

export default function PlaidLinkButton({ onConnected }: PlaidLinkButtonProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const handingOff = useRef(false);

  const buttonLabel =
    phase === "loading-token"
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
      const body = (await response.json().catch(() => null)) as { link_token?: unknown; error?: unknown } | null;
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

  const handleSuccess = async (publicToken: string, metadata: PlaidLinkOnSuccessMetadata) => {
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
  };

  return (
    <div className="flex flex-col items-start gap-3">
      <button
        type="button"
        className={primaryButtonClassName}
        onClick={start}
        disabled={phase !== "idle"}
        aria-busy={phase !== "idle"}
      >
        {buttonLabel}
      </button>
      {error && (
        <p className="rounded-xl bg-rosie-50 px-4 py-3 text-sm text-rosie-600" role="alert">
          {error}
        </p>
      )}
      {linkToken && phase === "linking" && (
        <PlaidLinkOpen
          token={linkToken}
          onSuccess={(publicToken, metadata) => {
            void handleSuccess(publicToken, metadata);
          }}
          onExit={(message) => {
            if (handingOff.current) {
              return;
            }
            setLinkToken(null);
            setPhase("idle");
            if (message) {
              setError(message);
            }
          }}
        />
      )}
    </div>
  );
}
