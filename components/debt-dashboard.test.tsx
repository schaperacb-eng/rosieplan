/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CompactDebtSnapshot } from "@/components/debt-dashboard";

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode;
    href: string;
  }) => <a href={href}>{children}</a>,
}));

afterEach(() => {
  cleanup();
});

describe("CompactDebtSnapshot", () => {
  it("renders the debt snapshot section open by default", () => {
    render(<CompactDebtSnapshot loans={[]} payments={[]} />);

    expect(screen.getByRole("button", { name: "Debt Snapshot" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByText("Total Debt")).toBeVisible();
  });
});
