/**
 * Panel lookup and the page arithmetic both chapter editors share.
 *
 * @packageDocumentation
 */
import type { ChaptersInHand } from "./store";

/** The bulk-create button inserted before Stash's panel */
export const BULK_ID = "manga-reader-chapters-bulk";

/** The bulk-edit button inserted beside the bulk-create button */
export const BULK_EDIT_ID = "manga-reader-chapters-bulk-edit";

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

/**
 * Sort key for a typed page number; invalid or empty pages sort last.
 *
 * @param value - Typed page number
 * @returns The page number when positive and finite, otherwise infinity
 */
export function pagePosition(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 1 ? n : Number.POSITIVE_INFINITY;
}

/** A row that carries a typed page number. */
export interface PagedRow {
  /** Typed page number. */
  page: string;
}

/**
 * Copies rows ordered by their page numbers, keeping ties in input order.
 *
 * @param rows - Rows carrying a typed page number
 * @returns A new array sorted by `pagePosition`.
 */
export function orderedByPage<T extends PagedRow>(rows: T[]): T[] {
  return rows
    .slice()
    .sort((a, b) => pagePosition(a.page) - pagePosition(b.page));
}

/**
 * Page indexes that appear more than once in a table.
 *
 * @param pageIndexes - One-based page numbers already mapped to indexes; negative values are ignored
 * @returns The set of indexes that occur at least twice
 */
export function duplicatesOf(pageIndexes: number[]): Set<number> {
  const seen = new Set<number>();
  const duplicates = new Set<number>();
  for (const at of pageIndexes) {
    if (at < 0) continue;
    if (seen.has(at)) duplicates.add(at);
    else seen.add(at);
  }
  return duplicates;
}

/**
 * The generic validity issue for one table row's page column.
 *
 * @param page - Trimmed typed page number
 * @param at - Page index from `pageIndexAt`
 * @param duplicates - Indexes repeated in the table
 * @returns A message id, or "" when the page itself is valid
 */
export function pageIssue(
  page: string,
  at: number,
  duplicates: Set<number>
): string {
  if (!page) return "mangaTools.chapters.bulk.noPage";
  if (at < 0) return "mangaTools.chapters.bulk.pageRange";
  if (duplicates.has(at)) return "mangaTools.chapters.bulk.pageTwice";
  return "";
}
