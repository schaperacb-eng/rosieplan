import type { PlaidConnectionStatus } from "@/lib/types/financial-account";

export function shouldShowSandboxHint(env: string | undefined): boolean {
  return (env ?? "sandbox").trim().toLowerCase() !== "production";
}

export function connectionStatusLabel(status: string): string {
  switch (status as PlaidConnectionStatus) {
    case "pending_initial_sync":
    case "active":
      return "Connected";
    case "syncing":
      return "Syncing";
    case "error":
      return "Needs attention";
    case "login_required":
      return "Reconnect required";
    case "disconnected":
      return "Disconnected";
    case "revoked":
      return "Revoked";
    default:
      return "Connected";
  }
}

export function connectionStatusDetail(status: string): string | null {
  if (status === "pending_initial_sync") {
    return "Transactions have not been imported yet.";
  }
  if (status === "login_required") {
    return "This connection needs to be refreshed in Plaid.";
  }
  if (status === "error") {
    return "The last connection step needs attention.";
  }
  return null;
}

export function connectionStatusTone(status: string): "ok" | "warn" | "muted" {
  if (status === "login_required" || status === "error" || status === "revoked") {
    return "warn";
  }
  if (status === "disconnected") {
    return "muted";
  }
  return "ok";
}
