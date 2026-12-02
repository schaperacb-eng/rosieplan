/**
 * @vitest-environment jsdom
 */
import FinancialAccountsDashboard from "@/components/financial-accounts-dashboard";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

describe("FinancialAccountsDashboard", () => {
  it("shows the account table with mocked data", () => {
    render(<FinancialAccountsDashboard />);

    expect(screen.getByRole("heading", { name: "Financial Accounts" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Account Name" })).toBeInTheDocument();
    expect(screen.getByText("Everyday checking")).toBeInTheDocument();
    expect(screen.getByText("Emergency fund")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Last Synced" })).toBeInTheDocument();
    expect(screen.getAllByText("Connected")).toHaveLength(2);
    expect(screen.getByText("Archived")).toBeInTheDocument();
  });

  it("opens the add account dialog", async () => {
    const user = userEvent.setup();
    const { container } = render(<FinancialAccountsDashboard />);
    const view = within(container);

    await user.click(view.getByRole("button", { name: "Add Account" }));

    expect(view.getByRole("heading", { name: "Add Account" })).toBeInTheDocument();
    expect(view.getByLabelText("Account nickname")).toBeInTheDocument();
  });
});
