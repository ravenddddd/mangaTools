/**
 * The reader's third way of laying the pages out: the whole gallery as one column,
 * scrolled downwards.
 *
 * Every other mode is **discrete** — one screen at a time, and the reader's place is
 * arithmetic on the place in the book. This one is not: the pages are stacked, the
 * browser scrolls them, and where the reader is depends on where the column happens
 * to be. What it keeps from the rest of the reader is the *place itself*: a page
 * rather than a pixel. Scrolling is the fifth way of moving it, after a turn, a
 * chapter jump, the progress bar and the key, and that is what lets the header, the
 * counter, the chapter menu and the bar go on saying the same things in all three
 * modes.
 *
 * **What it does not do is measure anything.** The other two modes ask the browser
 * where the pages ended up, because a screen's width depends on what is in it. A
 * column's height does not: a page's own shape says how tall its row is, and the
 * gallery answer carries that shape, so the column is the right height before a single
 * picture has arrived. Which is what keeps a reader halfway down a long gallery from
 * having the page move under their eyes as the images land.
 *
 * @packageDocumentation
 */
import type { MangaReaderPage } from "./spreads";
import {
  type MangaReaderFitMode,
  readSettings,
  readerFit,
} from "@/core/settings/reader";
import {
  CLASS_COLUMN,
  CLASS_SCROLL_PAGE,
  pageAspectRatio,
  renderStage,
  type ColumnRow,
} from "../stage";
import { settledZoom } from "./zoom";

/**
 * What the container is, while this mode is on.
 *
 * The same container the other two modes draw a screen into — see ensureColumn in
 * reader-render.ts — with the class that turns it from a centred row into a scrolling
 * column. A class rather than a `display` of its own: the container is a flex box in
 * every mode, and a mode that set `display: block` would have to put the centring
 * back by hand.
 */
export const CLASS_SCROLL = "is-scroll";
/**
 * The same mode, marked on the lightbox.
 *
 * For the one rule that is about *Stash's* furniture rather than this plugin's: the
 * next-page chevron sits against the right edge of the picture area, which is where
 * the column's bar now is. One class on each element, because one is about what this
 * plugin draws and the other is about where it is drawn.
 */
export const CLASS_SCROLLING = "manga-reader-position-scrolling";

/**
 * How much wider than the picture area a page is drawn, as a multiplier.
 *
 * In the two screen modes the zoom is a `transform` on the container, and it can be:
 * the pages are *fitted* into that container, so there is slack in both directions to
 * zoom into. Here there is none — a page is exactly as wide as the picture area — so
 * the very first notch of zoom-in makes it wider than the area, and what has to grow
 * is the **page itself** rather than a transform over it.
 *
 * That is not a detail of implementation. A transform on a scroll box does not move
 * its scroll range: the range is computed from the layout box, the transform is
 * painted after it, and a reader zoomed in would find the edges of the page
 * unreachable. A page that is *drawn* wider has a scroll range wide enough by
 * construction — which is the browser's own model of page zoom, and the reason the
 * drag in this mode is a drag of the scroll position rather than a pan.
 *
 * Kept here rather than in reader-render.ts because the rows are here: it is the width of
 * every row, so it is this module's number.
 */
let zoom = 1;

/** The picture-area box and width rule used to size scroll rows at zoom 1. */
export interface ColumnFit {
  /** Usable area width, with the progress bar's reserve taken off both sides */
  width: number;
  /** Picture area height, in pixels */
  height: number;
  /** How each page chooses its target width */
  mode: MangaReaderFitMode;
  /** Whether pages smaller than the target width may be enlarged */
  scaleUp: boolean;
}

let fit: ColumnFit = unmeasuredFit();
let viewportWidth = 0;
let layoutVersion = 0;

function hasFitBox(fit: ColumnFit): boolean {
  return fit.width > 0 && fit.height > 0;
}

function unmeasuredFit(): ColumnFit {
  return { width: 0, height: 0, ...readerFit(readSettings()) };
}

/** The current box and fit settings, or a zero-sized fit when not laid out */
function measuredFit(reserved: number): ColumnFit {
  const box = column?.getBoundingClientRect();
  if (!box || !(box.width > 0) || !(box.height > 0)) {
    viewportWidth = 0;
    return unmeasuredFit();
  }
  viewportWidth = box.width;
  return {
    width: Math.max(1, box.width - 2 * reserved),
    height: box.height,
    ...readerFit(readSettings()),
  };
}

/** Whether fit options changed since the column was last fitted */
export function columnFitChanged(): boolean {
  const wanted = readerFit(readSettings());
  return fit.mode !== wanted.mode || fit.scaleUp !== wanted.scaleUp;
}

/**
 * How far the column is zoomed, as a multiplier of the picture area's width
 *
 * @returns The current zoom multiplier
 */
export function columnZoom(): number {
  return zoom;
}

/**
 * Changes whenever the column's geometry changes, so derived ticks can refresh
 *
 * @returns The current layout version number
 */
export function columnLayoutVersion(): number {
  return layoutVersion;
}

/**
 * The widest displayed page row in the column, for placing the vertical bar
 *
 * @returns The column's width in pixels at the current zoom
 */
export function columnWidth(): number {
  if (!hasFitBox(fit)) return 0;
  let width = 0;
  for (const page of columnPages) {
    width = Math.max(width, columnRowWidth(page, fit));
  }
  return zoom * width;
}

/**
 * Whether the column is wider than the viewport it scrolls in.
 *
 * @returns True when there is sideways scroll room
 */
export function columnOverflows(): boolean {
  return viewportWidth > 0 && columnWidth() > viewportWidth + 1;
}

/**
 * The zoom one notch further in or out, clamped to the same range the screen modes
 * use — the same numbers, because it is the same gesture and a reader who is used to
 * one should not find the other stopping somewhere else.
 *
 * Pure, so that the range and the step are testable without a DOM: see zoom.ts for
 * the three numbers.
 *
 * @param current - Current zoom multiplier
 * @param factor - Multiplier applied to the zoom for one notch
 * @returns The clamped zoom after applying the factor
 */
export function zoomedBy(current: number, factor: number): number {
  return settledZoom(current, current * factor);
}

/**
 * Draws the rows at the zoom in hand — the width, and the cap that keeps them sharp
 *
 * @param next - Zoom multiplier to apply
 * @param reserved - Room kept for the progress bar on each side, in pixels
 * @returns The zoom in effect after the change
 */
export function setColumnZoom(next: number, reserved = 0): number {
  // Where the reader is, read before anything changes size. A zoom multiplies every
  // height by the same factor, so the page at this position is the page at the same
  // position afterwards; a new fit does not, so there the position is read again once
  // the plan is rebuilt (see `zoomChanged`).
  const before = virtual && column ? columnPageAt(column) : -1;
  const zoomChanged = next !== zoom;

  layoutVersion += 1;
  zoom = next;
  const nextFit = measuredFit(reserved);

  if (virtual) {
    if (hasFitBox(nextFit)) replan(nextFit);
    const at = zoomChanged || !column ? before : columnPageAt(column);
    renderWindow(at >= 0 ? at : 0, true);
    return zoom;
  }

  if (!column || columnPages.length === 0) return zoom;
  fit = nextFit;
  renderColumn();
  return zoom;
}

/** The column in hand, so a zoom can be drawn on it without being handed it again */
let column: HTMLElement | null = null;

/**
 * **How many pages a thousand-page gallery actually has on screen at once.**
 *
 * The column used to hold a row — an element and an `<img>` — for every page of the
 * gallery, which is memory and first paint paid for pages nobody is looking at. The
 * rows are now a window around the reader's place: the two padding boxes above and
 * below carry the height of what is not drawn, so the scroll range, the scrollbar,
 * the progress bar and every offset stay those of the whole book.
 *
 * Twelve is a viewport and a half of even a short page, and three rows of lead above
 * the page at the top survive a flick that lands mid-page. It is not a measurement:
 * rows are only removed when the place moves past the edge of the window, so an
 * oversized window costs a handful of elements and an undersized one would re-render
 * while the reader scrolls. Two window-lengths is the point below which the whole
 * column is cheaper to build than the bookkeeping.
 */
const COLUMN_WINDOW = 12;
/** Rows kept above the page at the top, so a flick has somewhere to land */
const COLUMN_LEAD = 3;
/** Flex gap between column children, matching `.manga-reader-column` */
export const COLUMN_GAP = 2;

/**
 * The width a page row is drawn at at zoom 1 for one fit.
 *
 * Fit screen caps the target width at the picture area's height as well as its usable
 * width; Fit width uses the usable width alone; Original uses the page's own pixels.
 * Scale up allows a page narrower than the target to grow to it; otherwise the page's
 * own width caps the row.
 *
 * @param page - Page whose row is measured
 * @param fit - Picture area box and width rule
 * @returns The row's pixel width at zoom 1
 */
export function columnRowWidth(page: MangaReaderPage, fit: ColumnFit): number {
  const natural = page.width > 0 ? page.width : 0;
  if (fit.mode === "original") {
    return natural > 0 ? natural : fit.width;
  }
  const target =
    fit.mode === "width" ? fit.width : Math.min(fit.width, fit.height);
  if (fit.scaleUp) return target;
  return Math.min(natural > 0 ? natural : target, target);
}

/**
 * The heights of every row at zoom 1, and where each begins, from the pages' own
 * shapes and the width the pages are fitted to.
 *
 * **Null when the column cannot be planned**: a box that has not been measured
 * (`fitted` 0), or a page whose own size Stash did not report. A row with no shape
 * has no height until its picture lands, so the offsets would be a guess that the
 * scrollbar and every jump would inherit — the column falls back to the full build,
 * which is what it always did, and the reader sees exactly what they saw before.
 *
 * Height is width times the page's own ratio, and the width is the fitted width
 * capped by the page's own pixels — the same two numbers the row itself is given.
 * Zoom is not in here: every height scales with it, so the plan is kept at zoom 1 and
 * multiplied where it is used.
 *
 * @param pages - Pages in reading order
 * @param fit - Picture area box and width rule
 * @returns The per-row heights and cumulative offsets at zoom 1, or null when the column cannot be planned
 */
export function columnPlan(
  pages: MangaReaderPage[],
  fit: ColumnFit | null
): {
  /** Height of each row at zoom 1, in pixels */
  heights: number[];
  /** Cumulative offsets at zoom 1, one per row plus the total */
  offsets: number[];
} | null {
  if (!fit || !hasFitBox(fit) || pages.length === 0) {
    return null;
  }

  const heights: number[] = [];
  const offsets: number[] = [0];

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    if (!(page.width > 0) || !(page.height > 0)) return null;

    const width = columnRowWidth(page, fit);
    const height = width * (page.height / page.width);
    heights.push(height);
    offsets.push(offsets[i] + height);
  }

  return { heights, offsets };
}

/**
 * The page at a given offset in the column, from the plan's cumulative offsets.
 *
 * The first row whose bottom is below the edge, which is the page the reader is
 * looking *into*, with the geometry already in hand, so a scroll is a bisection over
 * numbers rather than a `getBoundingClientRect` for every row on screen.
 */
function columnOffset(
  offsets: number[],
  index: number,
  scale: number,
  gap: number
): number {
  return scale * offsets[index] + gap * (index + 1);
}

/**
 * Finds the page at a scroll offset by bisecting column positions.
 *
 * @param offsets - Cumulative row offsets at zoom 1, as built by columnPlan
 * @param at - Scroll offset, in pixels
 * @param scale - Zoom multiplier applied to the offsets
 * @param gap - Gap between rows, in pixels
 * @returns The page index at the offset, or -1 when there are no pages
 */
export function pageAtOffset(
  offsets: number[],
  at: number,
  scale: number,
  gap: number
): number {
  const count = offsets.length - 1;
  if (count <= 0) return -1;

  let low = 0;
  let high = count - 1;
  let found = count - 1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (columnOffset(offsets, mid + 1, scale, gap) - gap > at) {
      found = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  return found;
}

/**
 * The window of rows to draw for a page: `[start, end)`.
 *
 * The page at the top gets `COLUMN_LEAD` rows above it when there is room, so a
 * scroll that goes either way lands on pages already drawn. The window slides to
 * `count - size` at the end of the book rather than shrinking, because an image's
 * height is not known to the pixel until it lands and a window that changed size near
 * the end would move the bottom of the scroll range under the reader.
 *
 * @param count - Total number of rows
 * @param page - Page index at the top of the view
 * @param size - Number of rows to keep in the window
 * @returns The window's inclusive start and exclusive end row indices
 */
export function columnWindow(
  count: number,
  page: number,
  size = COLUMN_WINDOW
): {
  /** First row index in the window */
  start: number;
  /** One past the last row index in the window */
  end: number;
} {
  const width = Math.max(1, Math.min(size, count));
  const start = Math.min(
    Math.max(0, page - COLUMN_LEAD),
    Math.max(0, count - width)
  );
  return { start, end: Math.min(count, start + width) };
}

/**
 * The virtual column in hand, or null for the full build.
 *
 * One object rather than a handful of module variables: the plan it was built from
 * and the window it is drawing are one state and are reset together.
 */
let virtual: {
  plan: { heights: number[]; offsets: number[] };
  start: number;
  end: number;
} | null = null;
/** The pages the column is drawing, and how to name one — kept for re-windows */
let columnPages: MangaReaderPage[] = [];
let columnUrlOf: ((page: MangaReaderPage, index: number) => string) | null =
  null;
const columnUrls = new Map<number, string>();

function urlOf(index: number): string {
  let url = columnUrls.get(index);
  if (url === undefined) {
    url = columnUrlOf ? columnUrlOf(columnPages[index], index) : "";
    columnUrls.set(index, url);
  }
  return url;
}

function columnRows(
  start: number,
  end: number,
  fit: ColumnFit,
  virtualColumn: boolean
): ColumnRow[] {
  const rows: ColumnRow[] = [];
  const measured = hasFitBox(fit);
  for (let i = start; i < end; i++) {
    const page = columnPages[i];
    const natural = page.width > 0 ? page.width : 0;
    let width: string | undefined;
    let maxWidth: string | undefined;
    if (virtualColumn || measured) {
      const rowWidth = columnRowWidth(page, fit);
      width = zoom * rowWidth + "px";
      maxWidth = width;
    } else if (fit.mode === "original") {
      if (natural > 0) {
        width = zoom * natural + "px";
        maxWidth = width;
      } else {
        width = zoom * 100 + "%";
      }
    } else {
      width = zoom * 100 + "%";
      if (!fit.scaleUp && natural > 0) maxWidth = zoom * natural + "px";
    }

    rows.push({
      index: i,
      url: urlOf(i),
      aspectRatio: pageAspectRatio(page.width, page.height),
      width,
      maxWidth,
    });
  }
  return rows;
}

/** Sends the column's current window, zoom and fit to the stage root */
function renderColumn(): void {
  if (!column) return;

  if (virtual) {
    const { plan, start, end } = virtual;
    const count = columnPages.length;
    renderStage(column, {
      kind: "column",
      rows: columnRows(start, end, fit, true),
      pads: {
        top: columnOffset(plan.offsets, start, zoom, COLUMN_GAP) - COLUMN_GAP,
        bottom:
          columnOffset(plan.offsets, count, zoom, COLUMN_GAP) -
          columnOffset(plan.offsets, end, zoom, COLUMN_GAP),
      },
    });
    return;
  }

  renderStage(column, {
    kind: "column",
    rows: columnRows(0, columnPages.length, fit, false),
  });
}

/**
 * Draws the window around a page — the one place the set of rows can change.
 *
 * The pads take the place of everything not drawn, so the content's height and every
 * offset are those of the whole book: changing the window does not move the reader's
 * scroll position, and the scrollbar, the progress bar and a jump to a page all go on
 * meaning what they meant. A page already inside the window changes nothing but the
 * numbers.
 */
function renderWindow(page: number, force = false): void {
  if (!virtual || !column) return;

  const next = columnWindow(columnPages.length, Math.max(0, page));
  if (!force && next.start === virtual.start && next.end === virtual.end) {
    return;
  }
  virtual.start = next.start;
  virtual.end = next.end;
  renderColumn();
}

/**
 * The fitted width the plan is built from, with the room the bar stands on left out.
 *
 * A page's height is its width times its ratio, and the width is the fit capped by
 * the page's own pixels — so the plan is only right for the fit it was made at. A
 * zoom is a multiplier and does not belong here; a resize is a new plan.
 */
function replan(nextFit: ColumnFit): void {
  if (!virtual) return;
  const plan = columnPlan(columnPages, nextFit);
  if (!plan) return;
  virtual.plan = plan;
  fit = nextFit;
}

/**
 * Every page as a row of the column, in reading order — or, when the column can be
 * planned, the window around the page being read.
 *
 * Reading order and not path order: the list is the one the lightbox is reading, the
 * same list the other two modes lay out, so a gallery sorted by title scrolls in that
 * order here as well.
 *
 * Each row's height is **reserved from the page's own size**, and each page is no
 * wider than its own pixels: a page drawn wider than it was is a page made blurry, and
 * a row whose height is not known until its picture lands is the whole column jumping
 * down by one page every time one arrives.
 *
 * **Virtual or not is decided here, once per column.** A measurable box and every page
 * with a size of its own means the whole column can be laid out as arithmetic, and
 * only a window of it is drawn; anything else — a box not laid out yet, a page Stash
 * did not measure — is the full build this always was. Both paths render the same
 * React rows with the same width rule.
 *
 * @param into - Container element that will hold the column
 * @param pages - Pages to draw, in reading order
 * @param urlOf - Returns the image URL for a page at an index
 * @returns When urlOf is called, the image URL for the page at the index
 */
export function buildColumn(
  into: HTMLElement,
  pages: MangaReaderPage[],
  urlOf: (page: MangaReaderPage, index: number) => string
): void {
  column = into;
  columnPages = pages;
  columnUrlOf = urlOf;
  columnUrls.clear();
  virtual = null;
  fit = measuredFit(0);
  layoutVersion += 1;

  const plan = columnPlan(pages, fit);
  if (plan && pages.length > COLUMN_WINDOW * 2) {
    virtual = { plan, start: 0, end: 0 };
    renderWindow(0);
    return;
  }

  renderColumn();
}

/**
 * How far down a page's row begins, or null when the column has no such row
 *
 * @param into - Container element holding the column
 * @param index - Row index to locate
 * @returns The row's top offset in pixels, or null when the row does not exist
 */
export function rowOffset(into: HTMLElement, index: number): number | null {
  if (virtual && into === column) {
    if (index < 0 || index >= columnPages.length) return null;
    return columnOffset(virtual.plan.offsets, index, zoom, COLUMN_GAP);
  }

  const row = into.querySelectorAll("." + CLASS_SCROLL_PAGE)[index] as
    | HTMLElement
    | undefined;

  return row ? row.offsetTop : null;
}

/**
 * Which page the column has at its top.
 *
 * The planned column answers from its own arithmetic — the scroll position divided by
 * the zoom, bisected over the plan's offsets. The full build has no such numbers, so
 * it asks the browser where its rows are, as it always did.
 */
function virtualPageAt(at: number): number {
  if (!virtual) return -1;
  const offsets = virtual.plan.offsets;
  const count = offsets.length - 1;
  if (offsets[count] <= 0) return -1;
  return pageAtOffset(offsets, Math.max(0, at), zoom, COLUMN_GAP);
}

/**
 * Finds the page currently at the top of a scroll column.
 *
 * @param into - Container element holding the column
 * @returns The page index at the top of the column, or -1 when there are no rows
 */
export function columnPageAt(into: HTMLElement): number {
  if (virtual && into === column) return virtualPageAt(into.scrollTop || 0);

  const rows = into.querySelectorAll("." + CLASS_SCROLL_PAGE);
  if (rows.length === 0) return -1;

  const edge = into.getBoundingClientRect().top;

  // The rows are in reading order and their tops increase, so the first row whose
  // bottom is past the edge is found by bisection: a handful of layout reads per
  // scroll event instead of one for every page.
  let low = 0;
  let high = rows.length - 1;
  let found = rows.length - 1; // every row above the edge: the last page

  while (low <= high) {
    const mid = (low + high) >> 1;
    const rect = (rows[mid] as HTMLElement).getBoundingClientRect();
    if (rect.bottom > edge) {
      found = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  return found;
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

/**
 * How far the column can scroll, in pixels
 *
 * @param into - Container element holding the column
 * @returns The scrollable distance in pixels
 */
export function columnScrollMax(into: HTMLElement): number {
  return Math.max(0, (into.scrollHeight || 0) - (into.clientHeight || 0));
}

let columnLayer: HTMLElement | null = null;
let offsetTransform = "";

function layerOf(into: HTMLElement): HTMLElement | null {
  if (columnLayer?.parentElement === into) return columnLayer;
  columnLayer = into.querySelector<HTMLElement>("." + CLASS_COLUMN);
  return columnLayer;
}

/**
 * The horizontal scroll that keeps the viewport centre on the same point of the
 * column after its width changes from `beforeWidth` to `afterWidth`.
 *
 * @param left - Current horizontal scroll offset
 * @param viewport - Visible width of the scroll container
 * @param beforeWidth - Scrollable width before the change
 * @param afterWidth - Scrollable width after the change
 * @returns The anchored scroll offset, clamped to the new scroll range
 */
export function columnZoomLeft(
  left: number,
  viewport: number,
  beforeWidth: number,
  afterWidth: number
): number {
  if (!(viewport > 0) || !(beforeWidth > 0)) return 0;
  const centre = (left + viewport / 2) * (afterWidth / beforeWidth);
  const max = Math.max(0, afterWidth - viewport);
  return Math.min(Math.max(centre - viewport / 2, 0), max);
}

/**
 * Sizes the column layer from the whole column's widest row; the stylesheet keeps
 * the viewport as a floor.
 *
 * @param into - Container element holding the column
 * @param width - Width of the widest row at the current zoom, in pixels
 */
export function setColumnWidth(into: HTMLElement, width: number): void {
  const layer = layerOf(into);
  if (!layer) return;
  layer.style.width = width > 0 ? width + "px" : "";
}

/**
 * Moves the column layer by a sub-pixel scroll remainder. The browser rounds
 * scrollTop to whole pixels, so this carries the fraction during auto-scroll.
 *
 * @param into - Container element holding the column
 * @param offset - Visual offset in pixels
 */
export function setColumnOffset(into: HTMLElement, offset: number): void {
  const layer = layerOf(into);
  if (!layer) return;
  const rounded = Math.round(offset * 1000) / 1000;
  const transform = `translate3d(0, ${rounded}px, 0)`;
  if (transform === offsetTransform) return;
  offsetTransform = transform;
  layer.style.transform = transform;
}

/** Removes the sub-pixel offset from the column layer. */
export function clearColumnOffset(): void {
  offsetTransform = "";
  if (!columnLayer || columnLayer.style.transform === "") return;
  columnLayer.style.transform = "";
}

/**
 * Where the column is scrolled, as a fraction of its scroll range
 *
 * @param into - Container element holding the column
 * @returns The scroll position as a fraction between 0 and 1
 */
export function columnScrollFraction(into: HTMLElement): number {
  const max = columnScrollMax(into);
  if (!(max > 0)) return 0;
  return clamp01((into.scrollTop || 0) / max);
}

/**
 * Where a page begins, as a fraction of the column's scroll range
 *
 * @param into - Container element holding the column
 * @param page - Row index whose start is measured
 * @returns The page start as a fraction between 0 and 1
 */
export function columnPageScrollFraction(
  into: HTMLElement,
  page: number
): number {
  const max = columnScrollMax(into);
  if (!(max > 0)) return 0;
  const offset = rowOffset(into, page);
  if (offset === null) return 0;
  return clamp01(offset / max);
}

/** The page at a scroll offset, read without moving the column */
function pageAtScrollTop(into: HTMLElement, at: number): number {
  if (virtual && into === column) return virtualPageAt(at);

  const rows = into.querySelectorAll("." + CLASS_SCROLL_PAGE);
  if (rows.length === 0) return -1;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as HTMLElement;
    if ((row.offsetTop || 0) + (row.offsetHeight || 0) > at) return i;
  }
  return rows.length - 1;
}

/**
 * Scrolls the column to a fraction of its range, returning the page there
 *
 * @param into - Container element holding the column
 * @param fraction - Target position as a fraction of the scroll range
 * @returns The page index at the new scroll position
 */
export function scrollColumnToFraction(
  into: HTMLElement,
  fraction: number
): number {
  const target = clamp01(fraction) * columnScrollMax(into);
  const page = pageAtScrollTop(into, target);
  into.scrollTop = target;
  return page;
}

/**
 * Puts the column at a page, drawing the window around it first.
 *
 * The scroll position is set while the window that contains the page is in the
 * document — a scroll to an offset no drawn row covers would be clamped to what the
 * pads happen to say, and the browser would put the reader somewhere else.
 *
 * @param into - Container element holding the column
 * @param page - Row index to scroll to
 * @param within - Extra pixels to scroll past the row's top
 */
export function scrollColumnTo(
  into: HTMLElement,
  page: number,
  within = 0
): void {
  const offset = rowOffset(into, page);
  if (offset === null) return;

  if (virtual && into === column) renderWindow(page);
  into.scrollTop = offset + within;
}

/**
 * The reader scrolled: slide the window if the page at the top has moved near its
 * edge. Called from the scroll handler, after the place has been read.
 *
 * Near the edge rather than past it: one row of margin each way, so a scroll that is
 * still inside the window draws nothing, and one that has nearly left it has its next
 * pages already there.
 *
 * @param into - Container element holding the column
 */
export function columnScrolled(into: HTMLElement): void {
  if (!virtual || into !== column) return;
  const at = columnPageAt(into);
  if (at < 0) return;
  if (at < virtual.start + 1 || at > virtual.end - 2) renderWindow(at);
}

/**
 * The column is gone — a mode that draws screens took the container back.
 *
 * The pages and the plan belong to the column that was built: keeping them would be a
 * window drawn from a book the container is no longer showing (see removeColumn in
 * reader-render.ts, which is the only caller).
 */
export function forgetColumn(): void {
  clearColumnOffset();
  columnLayer = null;
  column = null;
  virtual = null;
  columnPages = [];
  columnUrlOf = null;
  columnUrls.clear();
  zoom = 1;
  viewportWidth = 0;
  fit = unmeasuredFit();
}
