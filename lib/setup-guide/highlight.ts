/** Href fallback so a nav that does not set data-setup-target can still be highlighted. */
export const SETUP_TARGET_HREFS: Record<string, string> = {
  budget: "/dashboard",
  savings: "/dashboard/savings",
  accounts: "/dashboard/accounts",
  transactions: "/dashboard/transactions",
  debt: "/dashboard/debt",
  categories: "/dashboard/categories",
  assets: "/dashboard/assets",
  print: "/dashboard/print",
};

export function findSetupHighlightElements(
  root: ParentNode,
  targets: readonly string[],
): HTMLElement[] {
  const found: HTMLElement[] = [];
  const seen = new Set<HTMLElement>();

  const add = (node: Element) => {
    if (!(node instanceof HTMLElement) || seen.has(node)) {
      return;
    }
    if (node.closest("[data-setup-guide-dialog], [data-setup-guide-launcher]")) {
      return;
    }
    seen.add(node);
    found.push(node);
  };

  for (const target of targets) {
    if (!/^[a-z0-9-]+$/.test(target)) {
      continue;
    }
    root.querySelectorAll(`[data-setup-target="${target}"]`).forEach(add);
    const href = SETUP_TARGET_HREFS[target];
    if (!href) {
      continue;
    }
    root.querySelectorAll(`a[href="${href}"]`).forEach(add);
  }

  return found;
}

export function applySetupHighlight(root: ParentNode, targets: readonly string[]): () => void {
  const elements = findSetupHighlightElements(root, targets);
  for (const element of elements) {
    element.classList.add("setup-guide-target");
  }

  const primary = targets[0];
  if (primary) {
    const primaryMatch = elements.find((element) => {
      if (element.getClientRects().length === 0) {
        return false;
      }
      return (
        element.getAttribute("data-setup-target") === primary ||
        element.getAttribute("href") === SETUP_TARGET_HREFS[primary]
      );
    });
    primaryMatch?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  return () => {
    for (const element of elements) {
      element.classList.remove("setup-guide-target");
    }
  };
}

/**
 * Space the guide clears so the header, and a bottom tab bar when one is on screen, stay visible.
 * The phone layout's tab bar is a bottom nav labeled Dashboard. This does not import that file.
 */
export function measureGuideChrome(doc: Document): { headerBottom: number; obstruction: number } {
  const header = doc.querySelector("[data-dashboard-header]");
  const measuredHeader =
    header instanceof HTMLElement ? header.getBoundingClientRect().bottom : 0;
  const headerBottom = measuredHeader > 1 ? measuredHeader : 64;

  let obstruction = 0;
  const tab = doc.querySelector("nav[aria-label='Dashboard']");
  if (tab instanceof HTMLElement) {
    const rect = tab.getBoundingClientRect();
    const viewportHeight = doc.documentElement.clientHeight || 0;
    if (rect.height > 0 && viewportHeight > 0 && rect.bottom >= viewportHeight - 1 && rect.top > headerBottom) {
      obstruction = Math.max(0, viewportHeight - rect.top);
    }
  }

  return { headerBottom, obstruction };
}
