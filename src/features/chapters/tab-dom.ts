/** Panel lookup and the page arithmetic both chapter editors share. */
import type { ChaptersInHand } from "./tab-state";

/** The bulk-create button inserted before Stash's panel */
export const BULK_ID = "manga-reader-chapters-bulk";

/** Marks the host of the bulk entry root between Stash's button and the panel */
export const BULK_HOST = "data-manga-reader-bulk-host";

/**
 * Stash's panel, or null when it is not on screen.
 *
 * Found by the shape rather than by a class of its own: Stash's chapters panel is a
 * button and a `div.container` beside it, which is a shape nothing else in a
 * gallery page has. A tab this plugin cannot find is a tab it leaves alone.
 */
export function findPanel(): HTMLElement | null {
  const panels = document.querySelectorAll(".container");
  for (let i = 0; i < panels.length; i++) {
    const panel = panels[i] as HTMLElement;
    if (isStashButton(stashButtonBefore(panel))) return panel;
  }

  return null;
}

/**
 * Stash's Create button above a panel, stepping over this plugin's own button.
 *
 * The bulk editor's entry sits **to the right of** Stash's, which puts it between that
 * button and the panel — and the panel is found by the button above it, so a walk that
 * stopped at the first node would find ours, refuse it, and lose the tab on every
 * later pass. Ours carries an id, and that is what this steps over.
 */
export function stashButtonBefore(panel: HTMLElement): Element | null {
  let at = panel.previousElementSibling;
  while (at && (at.id === BULK_ID || at.getAttribute(BULK_HOST) !== null)) {
    at = at.previousElementSibling;
  }
  return at;
}

/** Keeps the bulk entry's host immediately after Stash's Create button */
export function placeBulkHost(owner: HTMLElement, host: HTMLElement): void {
  if (owner.nextElementSibling !== host) {
    owner.parentNode?.insertBefore(host, owner.nextElementSibling);
  }
}

/**
 * Whether a node is the button Stash renders above its list.
 *
 * Read by tag and class rather than by `matches`, and by attribute rather than by
 * `hasAttribute`, so that the same code runs against the test world's elements —
 * which have the shapes this plugin uses and not a selector engine.
 */
export function isStashButton(node: Element | null): node is HTMLElement {
  return !!node && node.tagName === "BUTTON" && node.classList.contains("btn");
}

/**
 * Where a page number points, or -1 when it points at nothing.
 *
 * One-based, and a *position in the pages as this tab fetched them* — which is path
 * order, the order Stash's own chapter numbers count in and the order the number means
 * when the form is saved. Both editors ask this, so a preview and a write can never
 * disagree about which page a number names.
 */
export function pageIndexAt(value: string, gallery: ChaptersInHand): number {
  const n = Number(value);
  // Whole numbers only: `2.5` is in range and finite, and would index
  // `pages[1.5]` — undefined — in every caller that trusts this answer.
  return Number.isInteger(n) && n >= 1 && n <= gallery.pages.length
    ? n - 1
    : -1;
}
