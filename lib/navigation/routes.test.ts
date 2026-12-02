import { describe, expect, it } from "vitest";
import {
  dashboardSections,
  getPostLoginPath,
  isSectionActive,
  mobileTabSections,
  prefersMobileHome,
} from "@/lib/navigation/routes";

describe("dashboard sections", () => {
  it("keeps the budget tab off nested dashboard routes", () => {
    const budget = dashboardSections[0];

    expect(isSectionActive("/dashboard", budget)).toBe(true);
    expect(isSectionActive("/dashboard/home", budget)).toBe(false);
    expect(isSectionActive("/dashboard/debt/loan-1", budget)).toBe(false);
  });

  it("highlights a section on its detail routes", () => {
    const debt = dashboardSections.find((section) => section.label === "Debt");

    expect(debt).toBeDefined();
    expect(isSectionActive("/dashboard/debt", debt!)).toBe(true);
    expect(isSectionActive("/dashboard/debt/loan-1", debt!)).toBe(true);
    expect(isSectionActive("/dashboard/assets", debt!)).toBe(false);
  });

  it("puts home first on the phone and leaves the desktop sections unchanged", () => {
    expect(mobileTabSections.map((section) => section.label)).toEqual([
      "Home",
      ...dashboardSections.map((section) => section.label),
    ]);
    expect(isSectionActive("/dashboard/home", mobileTabSections[0])).toBe(true);
  });
});

describe("getPostLoginPath", () => {
  it("sends a phone to available to spend and a wider screen to the ledger", () => {
    expect(getPostLoginPath(true)).toBe("/dashboard/home");
    expect(getPostLoginPath(false)).toBe("/dashboard");
  });

  it("does not guess a phone viewport without a browser", () => {
    expect(prefersMobileHome()).toBe(false);
  });
});
