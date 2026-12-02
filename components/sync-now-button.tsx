"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const buttonClassName =
  "rounded-full border border-sage-200 bg-white px-4 py-2 text-sm font-medium text-sage-700 transition-colors hover:bg-sage-50 disabled:cursor-not-allowed disabled:opacity-60";

export default function SyncNowButton({ itemId }: { itemId: string }) {
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sync = async () => {
    setSyncing(true);
    setError(null);
    try {
      const response = await fetch("/api/plaid/sync", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plaid_item_id: itemId }),
      });
      const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
      if (!response.ok) {
        setError(typeof body?.error === "string" ? body.error : "Sync failed.");
        setSyncing(false);
        return;
      }
      if (typeof body?.error === "string" && body.error) {
        setError(body.error);
      }
      setSyncing(false);
      router.refresh();
    } catch {
      setError("Sync failed.");
      setSyncing(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <button type="button" className={buttonClassName} onClick={sync} disabled={syncing}>
        {syncing ? "Syncing…" : "Sync now"}
      </button>
      {error ? (
        <p className="max-w-xs text-sm text-rosie-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
