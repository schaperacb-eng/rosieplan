/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import ConnectedAccounts from "@/components/connected-accounts";
import PlaidLinkButton from "@/components/plaid-link-button";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("react-plaid-link", () => ({
  usePlaidLink: () => ({
    open: vi.fn(),
    ready: false,
    error: null,
  }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PlaidLinkButton", () => {
  it("shows an error when link token creation fails", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ error: "You must be signed in to connect a bank." }),
      }),
    );

    render(<PlaidLinkButton onConnected={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Connect a bank" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You must be signed in to connect a bank.",
    );
    expect(screen.getByRole("button", { name: "Connect a bank" })).toBeEnabled();
  });

  it("waits for Plaid after a link token is issued", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ link_token: "link-sandbox-123" }),
      }),
    );

    render(<PlaidLinkButton onConnected={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Connect a bank" }));

    expect(await screen.findByRole("button", { name: "Waiting for Plaid…" })).toBeDisabled();
  });
});

describe("ConnectedAccounts", () => {
  it("lists institutions and accounts and explains the sandbox login", () => {
    render(
      <ConnectedAccounts
        userEmail="ada@example.com"
        showSandboxHint
        loadError={null}
        institutions={[
          {
            id: "item-1",
            institutionName: "First Platypus Bank",
            connectionStatus: "pending_initial_sync",
            syncError: null,
            accounts: [
              {
                id: "acct-1",
                name: "Plaid Checking",
                officialName: "Plaid Gold Checking",
                mask: "0000",
                accountKind: "checking",
                subtype: "checking",
                isoCurrencyCode: "USD",
                isHidden: false,
                currentBalance: 110,
                availableBalance: 100,
              },
            ],
          },
        ]}
      />,
    );

    expect(screen.getByRole("heading", { name: "Accounts" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "First Platypus Bank" })).toBeVisible();
    expect(screen.getByText("Plaid Checking")).toBeVisible();
    expect(screen.getByText(/Transactions have not been imported/)).toBeVisible();
    expect(screen.getByText(/user_good/)).toBeVisible();
  });

  it("shows a load error instead of the empty state", () => {
    render(
      <ConnectedAccounts
        userEmail="ada@example.com"
        showSandboxHint={false}
        loadError="Bank tables are not available yet."
        institutions={[]}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Bank tables are not available yet.");
    expect(screen.queryByText("No banks connected yet")).not.toBeInTheDocument();
    expect(screen.queryByText(/user_good/)).not.toBeInTheDocument();
  });
});
