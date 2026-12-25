/**
 * Manga Reader — how a gallery's pages go together into screens.
 *
 * Pure data plus pure functions: no PluginApi, no DOM. The unit tests call these
 * directly, and that is the reason they live in a file of their own — the reader
 * that consumes them is DOM surgery inside Stash's own lightbox, and a test that
 * had to drive *that* would be testing Stash's markup rather than the pairing.
 *
 * READING ORDER, NOT VISUAL ORDER. A screen's `pages` come in the order they are
 * read: `pages[0]` is the earlier page. The direction setting is applied when the
 * screen is drawn: right-to-left reverses the pair in CSS, left-to-right keeps the
 * DOM order. Keeping direction out of this file means the pairing rules have no
 * direction in them to get wrong.
 *
 * @packageDocumentation
 */

/** One page, as far as pairing cares. Dimensions come from Stash's image rows. */
export interface MangaReaderPage {
  /**
   * The page's identity.
   *
   * The image id normally, and the **file id** when "physical pages" is on — the
   * only id that can tell two occurrences of the same image apart. Chapters,
   * placement and the reader's own position all key on this.
   */
  id: string;
  /**
   * The image this page draws, when `id` is not it (physical pages).
   *
   * The bytes are the image's, so the URL, the carousel check and the lightbox's
   * own handover all need the image id even when the page is a file occurrence.
   * Absent in the deduped mode, where `id` is the image id.
   */
  imageId?: string;
  /** The page's width in pixels as Stash reported it */
  width: number;
  /** The page's height in pixels as Stash reported it */
  height: number;
  /**
   * Stash's own URL for this page, when the API gave one. Only its query is used
   * — it carries the file's version stamp, which is what makes the reader's
   * requests the same cached images the lightbox's own are. Optional, because a
   * page can be built without it (the tests' fixtures are), and a page without one
   * is still read; it is just fetched the slow way. See pageUrl below.
   */
  url?: string;
}

/**
 * The URL this plugin fetches one page from: Stash's own, rebuilt on its own path.
 *
 * **Only the query is kept**, and the query is the whole reason the URL is read off
 * the API at all: it carries the file's version stamp. Stash answers the stamped URL
 * `immutable` for a year and the bare `/image/<id>/image` with `no-cache`, so a page
 * built from the id alone is fetched again on every showing — even with the lightbox
 * displaying that same page at that same moment. Keeping the stamp is what makes the
 * reader's request the one the browser already has.
 *
 * The *path* is this plugin's own, relative and hostless, so a Stash behind a reverse
 * proxy whose URLs name a host the browser cannot resolve still serves its pages.
 * Every page this plugin draws comes through here — the column, the screens, and the
 * bulk editor's preview — so there is one URL per page rather than one per caller.
 *
 * @param page - The page to build a URL for
 * @returns The hostless image URL, keeping the page's query when present
 */
export function pageUrl(page: MangaReaderPage): string {
  const query = /\?.*$/.exec(page.url || "");
  // The image id, not the page id: in physical mode a page is a file occurrence,
  // and `/image/<file id>/image` is not a route. The bytes are the image's.
  return (
    "/image/" + (page.imageId || page.id) + "/image" + (query ? query[0] : "")
  );
}

/** One screenful: what the reader puts on screen at once. */
export interface MangaReaderScreen {
  /** Index into the page list of this screen's *first* page */
  start: number;
  /** One page, or the two that share a screen — in reading order */
  pages: MangaReaderPage[];
}

/** Options controlling how reader pages are paired into spreads. */
export interface MangaReaderSpreadOptions {
  /** The first page stands alone: a cover is not the left half of anything. */
  coverAlone: boolean;
  /** Treat a page wider than it is tall as one image spanning two pages. */
  detectSpreads: boolean;
  /**
   * Whether two pages share a screen at all.
   *
   * It was not an option here until the reader drew the pages itself: with the mode
   * off, Stash's lightbox drew them, and the pairing was only ever asked for while it
   * was on. Now that one switch means "one page or two", it is a question this file has
   * to be able to answer.
   */
  double: boolean;
}

/** Default page-pairing options for the reader. */
export const DEFAULT_SPREAD_OPTIONS: MangaReaderSpreadOptions = {
  coverAlone: true,
  detectSpreads: true,
  double: true,
};

/**
 * How much wider than tall a page has to be before it is taken for a spread.
 *
 * A page scanned on its side is the case no ratio can settle: a rotated single
 * page is as wide as a spread is, and nothing in the numbers tells the two apart.
 */
const SPREAD_RATIO = 1;

/**
 * Whether a page takes a screen of its own because it spans two of them.
 *
 * @param page - The page to test
 * @returns True when the page is wider than it is tall
 */
export function isWideSpreadPage(page: MangaReaderPage): boolean {
  // A page whose size Stash did not report is not evidence of anything, so it
  // pairs like an ordinary page rather than standing alone.
  if (!page.height || page.width <= 0) return false;

  return page.width / page.height > SPREAD_RATIO;
}

/**
 * Every screen of a gallery, in order.
 *
 * A single pass from the front, because the rule is about *pairs* and nothing
 * later can change whether an earlier page was pairable:
 *
 *   - the cover stands alone when coverAlone is on;
 *   - a page that is a spread stands alone;
 *   - two ordinary pages share a screen;
 *   - a page whose neighbour is a spread stands alone, which is the case that
 *     leaves a screen with one page in the middle of a book.
 *
 * @param pages - The gallery's pages, in reading order
 * @param options - Overrides for the default pairing options
 * @returns The screens in reading order
 */
export function layout(
  pages: MangaReaderPage[],
  options?: Partial<MangaReaderSpreadOptions>
): MangaReaderScreen[] {
  const opts: MangaReaderSpreadOptions = {
    ...DEFAULT_SPREAD_OPTIONS,
    ...(options || {}),
  };
  const screens: MangaReaderScreen[] = [];

  const pairable = (page: MangaReaderPage): boolean =>
    !(opts.detectSpreads && isWideSpreadPage(page));

  let i = 0;
  const standAlone = (): void => {
    screens.push({ start: i, pages: [pages[i]] });
    i += 1;
  };

  if (opts.coverAlone && i < pages.length) {
    standAlone();
  }

  while (i < pages.length) {
    const next = opts.double ? pages[i + 1] : undefined;
    if (next && pairable(pages[i]) && pairable(next)) {
      screens.push({ start: i, pages: [pages[i], next] });
      i += 2;
    } else {
      standAlone();
    }
  }

  return screens;
}

/**
 * Which screen a page is on, or -1 when the index is not in the list.
 *
 * Takes a page index rather than a screen index: `place` is a page while screens
 * hold one or two, and this is the conversion between them.
 *
 * @param screens - The screens to search
 * @param pageIndex - Index of the page in the page list
 * @returns Index of the screen holding the page, or -1 when it is not there
 */
export function screenAt(
  screens: MangaReaderScreen[],
  pageIndex: number
): number {
  for (let i = 0; i < screens.length; i++) {
    const screen = screens[i];
    if (
      pageIndex >= screen.start &&
      pageIndex < screen.start + screen.pages.length
    ) {
      return i;
    }
  }

  return -1;
}

/**
 * Which half a lone page occupies for the page-turn animation.
 *
 * A single page joins the half it would take in a spread so the flip can carry it
 * onto or off from the other half. The leading side is the leaf being turned:
 * right in left-to-right reading, left in right-to-left. A trailing single page
 * sits on the half where that leaf lands. A wide spread is left centred: it is
 * one image spanning both halves, not a page standing on either side.
 *
 * @param screens - The screens the page belongs to
 * @param at - Index of the screen holding the lone page
 * @param direction - Reading direction
 * @param detectSpreads - Whether wide pages are treated as spreads
 * @returns The half the lone page occupies, or null for a pair or a wide spread
 */
export function singleSide(
  screens: MangaReaderScreen[],
  at: number,
  direction: "ltr" | "rtl",
  detectSpreads: boolean
): "left" | "right" | null {
  const screen = screens[at];
  if (screen?.pages.length !== 1) return null;
  const page = screen.pages[0];
  if (detectSpreads && isWideSpreadPage(page)) return null;

  const isNormalLone = (candidate: MangaReaderScreen | undefined): boolean => {
    if (candidate?.pages.length !== 1) return false;
    const lone = candidate.pages[0];
    return !(lone && detectSpreads && isWideSpreadPage(lone));
  };
  const leadingAt = (index: number): boolean => {
    const previous = screens[index - 1];
    const next = screens[index + 1];
    if (next?.pages.length === 2) return true;
    if (previous?.pages.length === 2) return false;
    if (isNormalLone(previous)) return !leadingAt(index - 1);
    if (!previous) return true;
    if (!next) return false;
    return true;
  };
  const leading = leadingAt(at);

  const right = direction === "ltr" ? leading : !leading;
  return right ? "right" : "left";
}

/**
 * How far the reader's place has to move to reach the screen next to this one.
 *
 * Signed, and counted from the page the reader is actually on: forward from the
 * first page of a pair is two, and from the second is one. Zero means there is no
 * screen that way, which is the end of the book.
 *
 * @param screens - The screens the page belongs to
 * @param pageIndex - Index of the page the reader is on
 * @param direction - 1 for forward, -1 for backward
 * @returns The signed page-index delta to the adjacent screen, or 0 at the end
 */
export function stepsToAdjacent(
  screens: MangaReaderScreen[],
  pageIndex: number,
  direction: 1 | -1
): number {
  const at = screenAt(screens, pageIndex);
  if (at < 0) return 0;

  const target = screens[at + direction];
  if (!target) return 0;

  return target.start - pageIndex;
}

/**
 * The page just past one screen's edge, in reading order.
 *
 * @param screens - Screens in reading order
 * @param at - Index of the screen whose edge is wanted
 * @param direction - 1 for the page after the screen, -1 for the page before it
 * @returns The page index, or null when there is no such screen
 */
export function screenEdge(
  screens: MangaReaderScreen[],
  at: number,
  direction: 1 | -1
): number | null {
  const screen = screens[at];
  if (!screen) return null;
  return direction === 1
    ? screen.start + screen.pages.length
    : screen.start - 1;
}
