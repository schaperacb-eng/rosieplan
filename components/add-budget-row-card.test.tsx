/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import AddBudgetRowCard from "@/components/add-budget-row-card";
import type { Category } from "@/lib/types/category";

const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock("@/components/category-select", () => ({
  default: ({
    id,
    value,
    onChange,
  }: {
    id: string;
    value: string;
    onChange: (value: string) => void;
  }) => (
    <label htmlFor={id}>
      Category
      <input
        id={id}
        aria-label="Category"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  ),
}));

const categories: Category[] = [
  {
    id: "cat-1",
    user_id: "user-1",
    name: "Utilities",
    category_type: "expense",
    created_at: "2026-01-01T00:00:00Z",
  },
];

afterEach(() => {
  cleanup();
  refresh.mockReset();
});

describe("AddBudgetRowCard", () => {
  it("hides row details by default", () => {
    render(
      <AddBudgetRowCard
        categories={categories}
        savingsAccounts={[]}
        activeLoans={[]}
        onCategoryCreated={() => {}}
        onAdd={async () => ({})}
      />,
    );

    expect(screen.getByRole("button", { name: "+ Add Row" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryByLabelText("Description")).not.toBeVisible();
  });

  it("shows the form when + Add Row is clicked", async () => {
    const user = userEvent.setup();

    render(
      <AddBudgetRowCard
        categories={categories}
        savingsAccounts={[]}
        activeLoans={[]}
        onCategoryCreated={() => {}}
        onAdd={async () => ({})}
      />,
    );

    await user.click(screen.getByRole("button", { name: "+ Add Row" }));

    expect(screen.getByRole("button", { name: "− Close Add Row" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByLabelText("Description")).toBeVisible();
  });

  it("keeps the form open when validation fails", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn(async () => ({ error: "Category is required." }));

    render(
      <AddBudgetRowCard
        categories={categories}
        savingsAccounts={[]}
        activeLoans={[]}
        onCategoryCreated={() => {}}
        onAdd={onAdd}
      />,
    );

    await user.click(screen.getByRole("button", { name: "+ Add Row" }));
    await user.type(screen.getByLabelText("Description"), "Electric bill");
    await user.type(screen.getByLabelText("Category"), "Utilities");
    await user.type(screen.getByLabelText("Budget"), "120");
    await user.click(screen.getByRole("button", { name: /^add row$/i }));

    await waitFor(() => {
      expect(screen.getByText("Category is required.")).toBeVisible();
    });

    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Description")).toHaveValue("Electric bill");
    expect(screen.getByRole("button", { name: "− Close Add Row" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it("clears and collapses after a successful row addition", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn(async () => ({}));

    render(
      <AddBudgetRowCard
        categories={categories}
        savingsAccounts={[]}
        activeLoans={[]}
        onCategoryCreated={() => {}}
        onAdd={onAdd}
      />,
    );

    await user.click(screen.getByRole("button", { name: "+ Add Row" }));
    await user.type(screen.getByLabelText("Description"), "Electric bill");
    await user.type(screen.getByLabelText("Category"), "Utilities");
    await user.type(screen.getByLabelText("Budget"), "120");
    await user.click(screen.getByRole("button", { name: /^add row$/i }));

    await waitFor(() => {
      expect(onAdd).toHaveBeenCalledTimes(1);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByRole("button", { name: "+ Add Row" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    await user.click(screen.getByRole("button", { name: "+ Add Row" }));
    expect(screen.getByLabelText("Description")).toHaveValue("");
  });

  it("preserves entered values when manually collapsed and reopened", async () => {
    const user = userEvent.setup();

    render(
      <AddBudgetRowCard
        categories={categories}
        savingsAccounts={[]}
        activeLoans={[]}
        onCategoryCreated={() => {}}
        onAdd={async () => ({})}
      />,
    );

    await user.click(screen.getByRole("button", { name: "+ Add Row" }));
    await user.type(screen.getByLabelText("Description"), "Draft payment");

    await user.click(screen.getByRole("button", { name: "− Close Add Row" }));
    expect(screen.getByRole("button", { name: "+ Add Row" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    await user.click(screen.getByRole("button", { name: "+ Add Row" }));
    expect(screen.getByLabelText("Description")).toHaveValue("Draft payment");
  });

  it("does not submit budget data when collapsing without saving", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn(async () => ({}));

    render(
      <AddBudgetRowCard
        categories={categories}
        savingsAccounts={[]}
        activeLoans={[]}
        onCategoryCreated={() => {}}
        onAdd={onAdd}
      />,
    );

    await user.click(screen.getByRole("button", { name: "+ Add Row" }));
    await user.type(screen.getByLabelText("Description"), "Draft payment");
    await user.click(screen.getByRole("button", { name: "− Close Add Row" }));

    expect(onAdd).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
