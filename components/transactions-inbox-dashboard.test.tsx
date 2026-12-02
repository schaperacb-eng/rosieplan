/**
 * @vitest-environment jsdom
 */
import TransactionsInboxDashboard from "@/components/transactions-inbox-dashboard";
import DashboardNav from "@/components/dashboard-nav";
import { TransactionsInboxProvider } from "@/lib/transactions-inbox/inbox-context";
import { initialMockInboxTransactions, walmartSplitTemplate } from "@/lib/transactions-inbox/mock-data";
import type { MockInboxTransaction } from "@/lib/types/transaction-inbox-ui";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/transactions",
}));

function needsReviewMessage(count: number) {
  return (_content: string, node: Element | null) =>
    node?.textContent?.replace(/\s+/g, " ").trim() ===
    `${count} activit${count === 1 ? "y" : "ies"} need review`;
}

function renderInbox(initialTransactions?: MockInboxTransaction[]) {
  return render(
    <TransactionsInboxProvider initialTransactions={initialTransactions}>
      <TransactionsInboxDashboard />
    </TransactionsInboxProvider>,
  );
}

function findReviewButton(view: ReturnType<typeof within>, merchant: string) {
  const reviewButtons = view.getAllByRole("button", { name: "Review activity" });
  const button = reviewButtons.find((entry) => {
    const row = entry.closest("li");
    return row?.textContent?.includes(merchant) ?? false;
  });

  if (!button) {
    throw new Error(`Review button not found for ${merchant}`);
  }

  return button;
}

describe("TransactionsInboxDashboard", () => {
  it("shows Activity Review as the page title", () => {
    renderInbox();
    expect(screen.getByRole("heading", { name: "Activity Review" })).toBeInTheDocument();
  });

  it("shows Activity in main navigation with review badge", () => {
    render(
      <TransactionsInboxProvider>
        <DashboardNav />
      </TransactionsInboxProvider>,
    );
    expect(screen.getByRole("link", { name: /Activity/i })).toHaveTextContent("6");
  });

  it("shows the needs review count in the header", () => {
    const { container } = renderInbox();
    const view = within(container);

    expect(view.getByText(needsReviewMessage(6))).toBeInTheDocument();
  });

  it("approving activity removes it from Needs Review", async () => {
    const user = userEvent.setup();
    const { container } = renderInbox();
    const view = within(container);

    expect(view.getByText("Shell")).toBeInTheDocument();

    await user.click(findReviewButton(view, "Shell"));
    await user.click(view.getByRole("button", { name: "Approve Category" }));

    expect(view.queryByText("Shell")).not.toBeInTheDocument();
    expect(view.getByText(needsReviewMessage(5))).toBeInTheDocument();
  });

  it("excluding activity moves it to Excluded", async () => {
    const user = userEvent.setup();
    const { container } = renderInbox();
    const view = within(container);

    await user.click(findReviewButton(view, "Amazon"));
    await user.click(view.getByRole("button", { name: "Exclude" }));

    await user.click(view.getByRole("tab", { name: /^Excluded/i }));
    expect(view.getByText("Amazon")).toBeInTheDocument();
  });

  it("marking a transfer moves it to Transfers", async () => {
    const user = userEvent.setup();
    const { container } = renderInbox();
    const view = within(container);

    await user.click(findReviewButton(view, "Payroll"));
    await user.click(view.getByRole("button", { name: "Mark as Transfer" }));
    await user.click(view.getByRole("button", { name: "Save as transfer" }));

    await user.click(view.getByRole("tab", { name: /^Transfers/i }));
    expect(view.getByText("Payroll")).toBeInTheDocument();
  });

  it("saves a balanced split and marks activity reviewed", async () => {
    const user = userEvent.setup();
    const { container } = renderInbox();
    const view = within(container);

    await user.click(findReviewButton(view, "Walmart"));
    await user.click(view.getByRole("button", { name: "Split Transaction" }));
    await user.click(view.getByRole("button", { name: "Save split" }));

    expect(view.queryByText("Walmart")).not.toBeInTheDocument();

    await user.click(view.getByRole("tab", { name: /^Reviewed/i }));
    expect(view.getByText("Walmart")).toBeInTheDocument();
  });

  it("blocks split save when totals do not balance", async () => {
    const user = userEvent.setup();
    const { container } = renderInbox();
    const view = within(container);

    await user.click(findReviewButton(view, "Walmart"));
    await user.click(view.getByRole("button", { name: "Split Transaction" }));

    const amountInputs = view.getAllByRole("spinbutton");
    await user.clear(amountInputs[0]!);
    await user.type(amountInputs[0]!, "10");

    await user.click(view.getByRole("button", { name: "Save split" }));

    expect(
      view.getByText("Split amounts must total the transaction amount."),
    ).toBeInTheDocument();
    expect(view.getAllByText("Walmart").length).toBeGreaterThan(0);
  });

  it("matches an existing budget item and marks reviewed", async () => {
    const user = userEvent.setup();
    const { container } = renderInbox();
    const view = within(container);

    await user.click(findReviewButton(view, "Shell"));
    await user.click(view.getByRole("button", { name: "Match Existing" }));
    await user.click(view.getByRole("radio", { name: /Shell — gas fill-up/i }));
    await user.click(view.getByRole("button", { name: "Confirm match" }));

    expect(view.queryByText("Shell")).not.toBeInTheDocument();

    await user.click(view.getByRole("tab", { name: /^Reviewed/i }));
    expect(view.getByText("Shell")).toBeInTheDocument();
  });

  it("shows the empty inbox state when nothing needs review", () => {
    const reviewedOnly = initialMockInboxTransactions.map((transaction) =>
      transaction.reviewStatus === "needs_review"
        ? { ...transaction, reviewStatus: "reviewed" as const }
        : transaction,
    );

    const { container } = renderInbox(reviewedOnly);
    const view = within(container);

    expect(view.getByText("You're all caught up.")).toBeInTheDocument();
    expect(view.getByText("No activities need review.")).toBeInTheDocument();
  });
});

describe("walmart split template", () => {
  it("totals the Walmart mock transaction amount", () => {
    const total = walmartSplitTemplate.reduce(
      (sum, line) => sum + Number(line.amount),
      0,
    );
    expect(total).toBeCloseTo(142.67, 2);
  });
});
