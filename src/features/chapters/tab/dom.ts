/**
 * Panel lookup and the page arithmetic both chapter editors share.
 *
 * @packageDocumentation
 */
import type { ChaptersInHand } from "./store";

/** The bulk-create button inserted before Stash's panel */
export const BULK_ID = "manga-reader-chapters-bulk";

/** Marks the host of the bulk entry root between Stash's button and the panel */
export const BULK_HOST = "data-manga-reader-bulk-host";

/**
 * Stash's chapters panel: a `.container` preceded by its Create button.
 *
 * @returns Stash's chapters panel element, or null when it is not on the page
 */
export function findPanel(): HTMLElement | null {
  const panels = document.querySelectorAll(".container");
  for (let i = 0; i < panels.length; i++) {
    const panel = panels[i] as HTMLElement;
    if (isStashButton(stashButtonBefore(panel))) return panel;
  }

  return null;
}

/** The pane attributes that decide whether a panel is on screen. */
export const PANE_ATTRIBUTES = ["class", "aria-hidden", "hidden"];

/**
 * The Bootstrap tab pane holding a panel, when it is inside one.
 *
 * @param panel - Stash's chapters panel element
 * @returns The enclosing Bootstrap tab pane, or null when the panel is not inside one
 */
export function paneOf(panel: HTMLElement): Element | null {
  return panel.closest(".tab-pane");
}

/**
 * Whether the panel is on screen, not inside an inactive Bootstrap tab pane.
 *
 * @param panel - Stash's chapters panel element
 * @returns True when the panel is on screen
 */
export function panelShown(panel: HTMLElement): boolean {
  const pane = paneOf(panel);
  if (!pane) return true;
  return (
    pane.classList.contains("active") &&
    pane.getAttribute("aria-hidden") !== "true" &&
    !pane.hasAttribute("hidden")
  );
}

/**
 * Stash's Create button before a panel, stepping over this plugin's bulk button.
 *
 * @param panel - Stash's chapters panel element
 * @returns The preceding element, skipping this plugin's bulk host, or null
 */
export function stashButtonBefore(panel: HTMLElement): Element | null {
  let at = panel.previousElementSibling;
  while (at && (at.id === BULK_ID || at.getAttribute(BULK_HOST) !== null)) {
    at = at.previousElementSibling;
  }
  return at;
}

/**
 * Keeps the bulk entry's host immediately after Stash's Create button.
 *
 * @param owner - Stash's Create button
 * @param host - This plugin's bulk host element
 */
export function placeBulkHost(owner: HTMLElement, host: HTMLElement): void {
  if (owner.nextElementSibling !== host) {
    owner.parentNode?.insertBefore(host, owner.nextElementSibling);
  }
}

/**
 * Whether a node is Stash's Create button (tag/class check for the test DOM stub).
 *
 * @param node - Element to test
 * @returns True when the node is Stash's Create button
 */
export function isStashButton(node: Element | null): node is HTMLElement {
  return !!node && node.tagName === "BUTTON" && node.classList.contains("btn");
}

/**
 * One-based page number to zero-based index in `gallery.pages`, or -1.
 *
 * @param value - Typed page number
 * @param gallery - Gallery whose page count bounds the number
 * @returns The zero-based page index, or -1 when the value is not a valid page number
 */
export function pageIndexAt(value: string, gallery: ChaptersInHand): number {
  const n = Number(value);
  // Whole numbers only; 2.5 is in range but would index pages[1.5] as undefined.
  return Number.isInteger(n) && n >= 1 && n <= gallery.pages.length
    ? n - 1
    : -1;
}
