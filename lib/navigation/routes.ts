export const MOBILE_HOME_PATH = "/dashboard/home";
export const DESKTOP_HOME_PATH = "/dashboard";

/** Matches Tailwind's `sm` breakpoint so compact nav and post-login routing stay in sync. */
export const COMPACT_NAV_MEDIA_QUERY = "(max-width: 639px)";

export type DashboardSectionMatch = "exact" | "prefix";

export type DashboardSection = {
  href: string;
  label: string;
  match: DashboardSectionMatch;
};

export const dashboardSections: readonly DashboardSection[] = [
  { href: "/dashboard", label: "Budget", match: "exact" },
  { href: "/dashboard/savings", label: "Savings", match: "prefix" },
  { href: "/dashboard/assets", label: "Assets", match: "prefix" },
  { href: "/dashboard/debt", label: "Debt", match: "prefix" },
  { href: "/dashboard/categories", label: "Categories", match: "prefix" },
  { href: "/dashboard/print", label: "Print", match: "prefix" },
];

export const mobileTabSections: readonly DashboardSection[] = [
  { href: MOBILE_HOME_PATH, label: "Home", match: "prefix" },
  ...dashboardSections,
];

export function isSectionActive(
  pathname: string,
  section: DashboardSection,
): boolean {
  if (section.match === "exact") {
    return pathname === section.href;
  }

  return pathname === section.href || pathname.startsWith(`${section.href}/`);
}

/**
 * Phone browsers land on Available to Spend. Wider screens keep the budget ledger.
 * Pass the viewport check in from the web app; native apps can choose the path directly.
 */
export function getPostLoginPath(prefersMobileHome: boolean): string {
  return prefersMobileHome ? MOBILE_HOME_PATH : DESKTOP_HOME_PATH;
}

export function prefersMobileHome(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }

  return window.matchMedia(COMPACT_NAV_MEDIA_QUERY).matches;
}
