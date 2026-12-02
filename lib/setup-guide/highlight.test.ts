/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applySetupHighlight,
  findSetupHighlightElements,
  measureGuideChrome,
} from "@/lib/setup-guide/highlight";

describe("findSetupHighlightElements", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("finds marked nav items and the same href when the mark is missing", () => {
    document.body.innerHTML = `
      <a data-setup-target="budget" href="/dashboard">Budget</a>
      <a href="/dashboard/accounts">Accounts</a>
      <div data-setup-guide-dialog>
        <a href="/dashboard">Open Budget</a>
      </div>
    `;

    const budget = findSetupHighlightElements(document, ["budget"]);
    expect(budget.map((element) => element.textContent)).toEqual(["Budget"]);

    const accounts = findSetupHighlightElements(document, ["accounts"]);
    expect(accounts.map((element) => element.textContent)).toEqual(["Accounts"]);
  });

  it("rings the matches and clears them afterwards", () => {
    document.body.innerHTML = `<a data-setup-target="debt" href="/dashboard/debt">Debt</a>`;
    const clear = applySetupHighlight(document, ["debt"]);
    const link = document.querySelector("a");
    expect(link?.classList.contains("setup-guide-target")).toBe(true);
    clear();
    expect(link?.classList.contains("setup-guide-target")).toBe(false);
  });
});

describe("measureGuideChrome", () => {
  it("keeps a bottom dashboard nav clear of the guide", () => {
    document.body.innerHTML = `
      <header data-dashboard-header></header>
      <nav aria-label="Dashboard"></nav>
    `;
    const header = document.querySelector("header");
    const nav = document.querySelector("nav");
    if (!header || !nav) {
      throw new Error("missing chrome");
    }
    header.getBoundingClientRect = () =>
      ({ top: 0, bottom: 112, height: 112, left: 0, right: 375, width: 375, x: 0, y: 0, toJSON() {} }) as DOMRect;
    nav.getBoundingClientRect = () =>
      ({ top: 720, bottom: 800, height: 80, left: 0, right: 375, width: 375, x: 0, y: 720, toJSON() {} }) as DOMRect;
    vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(800);

    expect(measureGuideChrome(document)).toEqual({ headerBottom: 112, obstruction: 80 });
  });
});
