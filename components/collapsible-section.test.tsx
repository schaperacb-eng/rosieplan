/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Link from "next/link";
import { afterEach, describe, expect, it } from "vitest";
import CollapsibleSection from "@/components/collapsible-section";

afterEach(() => {
  cleanup();
});

describe("CollapsibleSection", () => {
  it("is open by default when defaultOpen is true", () => {
    render(
      <CollapsibleSection title="Debt Snapshot" defaultOpen>
        <p>Snapshot content</p>
      </CollapsibleSection>,
    );

    const toggle = screen.getByRole("button", { name: /debt snapshot/i });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Snapshot content")).toBeVisible();
  });

  it("collapses and reopens when the header is clicked", async () => {
    const user = userEvent.setup();

    render(
      <CollapsibleSection title="Debt Snapshot" defaultOpen>
        <p>Snapshot content</p>
      </CollapsibleSection>,
    );

    const toggle = screen.getByRole("button", { name: /debt snapshot/i });
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Snapshot content")).toBeVisible();
  });

  it("does not render optional action clicks as toggles", async () => {
    const user = userEvent.setup();

    render(
      <CollapsibleSection
        title="Debt Snapshot"
        defaultOpen
        action={<Link href="/dashboard/debt">View All Debt</Link>}
      >
        <p>Snapshot content</p>
      </CollapsibleSection>,
    );

    const toggle = screen.getByRole("button", { name: /debt snapshot/i });
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    await user.click(screen.getByRole("link", { name: "View All Debt" }));
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });
});
