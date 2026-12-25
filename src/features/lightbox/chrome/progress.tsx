/**
 * The reading progress bar: where the reader is in the book, and a way to move.
 *
 * The handle follows the pointer on every event with easing off. The jump is
 * throttled to PROGRESS_SCRUB_MS because a jump is a fetch and a decode.
 *
 * A page is a mark spanning the whole bar: page 0 at 0 and the last page at 1.
 * Clicking snaps to the nearest mark, and the read fill ends at the same mark.
 * A chapter is a tick at its first page. Column mode swaps the axis.
 *
 * The fraction, snap and tick arithmetic are pure functions tested directly.
 *
 * @packageDocumentation
 */
import { flushSyncWork, mountRoot, React, type ReactRoot } from "@/ui/react";
import { cx } from "@/native/stash";
import type { MangaReaderPlacedChapter } from "@/features/chapters/chapters";
import { SELECTOR_DISPLAY } from "../stash/stash-lightbox";
import {
  PROGRESS_HOLD_MS,
  PROGRESS_IDLE_MS,
  PROGRESS_NEVER,
} from "@/core/settings/reader";
import { chapterName } from "./chapter-name";

/** Everything the bar draws from, gathered at the moment it is drawn */
export interface ProgressState {
  /** The page the book is open at: the first page of the screen on show */
  at: number;
  /**
   * Whether the bar runs down the side of the picture rather than along the bottom.
   *
   * The third mode is a column of pages rather than a screen, and what a reader wants
   * out of a bar there is what they want out of a scrollbar: the same question — how
   * far through the book am I — asked of a picture that is taller than it is wide.
   * Everything below is the same bar with one axis swapped: the same four pixels of
   * paint, the same sixteen of aim, the same ticks, the same bubble, the same drag.
   */
  vertical: boolean;
  /**
   * Whether the pages were cut again on this pass, so that nothing on screen has been
   * measured under the layout the bar is about to describe.
   *
   * Set by the reader when the pairing changes — a mode switched, a cover taken off a
   * page of its own — and it means the width below is *not* a measurement of a screen
   * that is no longer on the page: it is the previous layout's, or the column's rows'.
   * What the bar does with it is forget what it was holding, rather than hold a number
   * that describes nothing.
   */
  relaid: boolean;
  /** Whether the horizontal bar runs right-to-left with the pages */
  rtl: boolean;
  /** How many pages the gallery has, which is what the bar is a fraction of */
  total: number;
  /**
   * The reader's current page, including a page a chunk load is still fetching.
   *
   * @returns The current page index.
   */
  currentPage(): number;
  /**
   * Whether a page's data is in hand, so seeking to it can draw without a fetch.
   *
   * @param page - Page index to check.
   * @returns True when the page is ready to draw.
   */
  readyAt(page: number): boolean;
  /**
   * Column mode's scroll contract, absent in the screen modes where a page is
   * already a screenful and the bar is a fraction of the page index.
   */
  column?: {
    /** The current scroll offset as a fraction of the column's scroll range
     *
     * @returns The current scroll offset as a fraction of the scroll range.
     */
    fraction(): number;
    /** Where a page starts in the scroll range, for chapter ticks
     *
     * @param page - The page index to place.
     * @returns Where the page starts, as a fraction of the scroll range.
     */
    pageFraction(page: number): number;
    /** Changes whenever the column geometry changes, so ticks are re-placed
     *
     * @returns A number that changes whenever the column geometry changes.
     */
    layoutKey(): number;
    /** Scrolls to a fraction, returning the page there
     *
     * @param fraction - The scroll offset as a fraction of the scroll range.
     * @returns The page index at that scroll position.
     */
    scrollToFraction(fraction: number): number;
    /** Reads the page at the top again after a drag */
    settle(): void;
    /**
     * Whether a released seek waits for its page's chunk before moving the column.
     * True for the lazily windowed column, false for a fully planned one.
     */
    deferSettle: boolean;
  };
  /**
   * How long the bar stays after the last thing that woke it, in milliseconds — with the
   * two settings that are not lengths of time in it: PROGRESS_HOLD_MS (only while the
   * pointer is on it) and PROGRESS_NEVER (until the lightbox closes).
   *
   * The reader's own, out of the options panel, and passed rather than read from the
   * settings here for the reason everything else in this state is: this half draws from
   * what it is given.
   */
  idleMs: number;
  /**
   * How wide the pages on show are, in pixels — which is how wide the bar is.
   *
   * Measured by the reader, from the pages it drew: the bar belongs to those pages
   * the way a book's own edge does, and a track wider or narrower than the picture
   * reads as a control floating over it rather than as a part of it.
   */
  width: number;
  /** The chapters, placed in the order being read — one tick each */
  chapters: MangaReaderPlacedChapter[];
  /** Current interface locale, so a language change redraws chapter labels */
  locale: string;
  /**
   * What the chapter a page is in is called, or "" for a page in none.
   *
   * Asked of the reader rather than worked out here: whether an image is in a
   * chapter is its own list's answer, and this half has page *numbers* only.
   *
   * @param page - The page index to name.
   * @returns The chapter's name, or "" when the page is in none.
   */
  chapterNameAt(page: number): string;
  /** Callbacks the bar asks the reader to perform */
  handlers: {
    /** The page the reader picked, by dragging the bar or clicking a chapter's tick
     *
     * @param at - The page index to seek to.
     */
    onSeek(at: number): void;
  };
}

/**
 * How long the bar waits between jumps, in milliseconds.
 *
 * Not a speed limit on the reader's hand — the handle above is never throttled. This
 * is how long the pictures are given, which is what a jump costs.
 */
export const PROGRESS_SCRUB_MS = 120;

/**
 * How long a released seek to an unloaded page waits before it is sent.
 *
 * A release only sends one jump, but pulling the bar again inside this window
 * replaces it rather than starting another heavy chunk query.
 */
const RELEASE_SEEK_MS = 120;

/**
 * How far a press may drift, in client pixels, and still be a click rather than a drag.
 *
 * A click on the bar stays where it landed through the small movement of the hand: a
 * long book puts more than a page under each of those pixels, so reading the pointer
 * again mid-click is what sent a click on the bar, or on a chapter's tick, to its
 * neighbouring page.
 */
const CLICK_SLOP_PX = 4;

/**
 * Where a page sits on the bar, as a fraction — see the note above.
 *
 * The marks span the whole track: page 0 at 0 and the last page at 1, which is
 * what dividing by `total - 1` buys. Dividing by `total` put the last page at
 * `(total - 1) / total` — a mark short of the end, with the bar's last slice left
 * empty in the one place the reader is certainly at the end of the book (visible
 * at four pages, where the marks sat at 0, 25, 50 and 75 per cent).
 *
 * @param page - The page index to place.
 * @param total - The number of pages in the gallery.
 * @returns The page's position on the bar, between 0 and 1.
 */
export function fractionOfPage(page: number, total: number): number {
  if (total <= 1) return 0;
  return Math.min(Math.max(page, 0), total - 1) / (total - 1);
}

/** The page a point on the bar is nearest to, which is the boundary at the half
 *
 * @param fraction - The point on the bar as a fraction of the track.
 * @param total - The number of pages in the gallery.
 * @returns The nearest page index, clamped to the gallery.
 */
export function pageAtFraction(fraction: number, total: number): number {
  if (total <= 1) return 0;
  const page = Math.round(fraction * (total - 1));
  return Math.min(Math.max(page, 0), total - 1);
}

/**
 * The chapters as ticks: where each begins, and one only where two begin together.
 *
 * A chapter starting past the end of the gallery has no tick to have — the list is
 * the reader's own and outlives the images under it — and a chapter with no name
 * still gets a tick, unnamed.
 */
export interface ProgressNode {
  /** The chapter's display name */
  name: string;
  /** Index of the chapter's first page */
  at: number;
  /** Position of the tick on the bar, as a fraction of the track */
  fraction: number;
}

const pageFractions =
  (total: number) =>
  (page: number): number =>
    fractionOfPage(page, total);

/** Builds the chapter and page markers for the progress bar.
 *
 * @param chapters - The placed chapters, one tick each.
 * @param total - The number of pages in the gallery.
 * @param fractionOf - Maps a page index to its fraction of the track.
 * @returns One tick per chapter's first page.
 */
export function progressNodes(
  chapters: MangaReaderPlacedChapter[],
  total: number,
  fractionOf: (page: number) => number = pageFractions(total)
): ProgressNode[] {
  const nodes: ProgressNode[] = [];
  const seen = new Set<number>();

  chapters.forEach((chapter, index) => {
    if (chapter.at < 0 || chapter.at >= total || seen.has(chapter.at)) return;
    seen.add(chapter.at);
    nodes.push({
      // A chapter with no name is named by its place, through the one helper the
      // header's menu also names it with: the two must not be able to disagree about
      // what an unnamed chapter is called.
      name: chapterName(chapter, index),
      at: chapter.at,
      fraction: fractionOf(chapter.at),
    });
  });

  return nodes;
}

/** The bar's own classes, kept together: the stylesheet names the same strings */
export const CLASS_BAR = "manga-reader-progress";
const CLASS_TRACK = "manga-reader-progress-track";
const CLASS_READ = "manga-reader-progress-read";
const CLASS_THUMB = "manga-reader-progress-thumb";
const CLASS_NODES = "manga-reader-progress-nodes";
const CLASS_PAGE_WORDS = "manga-reader-progress-page";
const CLASS_CHAPTER_WORDS = "manga-reader-progress-chapter";
const CLASS_NODE = "manga-reader-progress-node";
const CLASS_LABEL = "manga-reader-progress-label";
/** While a pointer is down: the handle is the pointer, and nothing eases */
const CLASS_SCRUBBING = "is-scrubbing";
/** While it is asleep: out of sight, and out of the way of clicks */
const CLASS_IDLE = "is-idle";
/** The arrangement: down the side of the picture rather than along its bottom */
const CLASS_VERTICAL = "is-vertical";
/** The horizontal bar runs right-to-left with the pages */
const CLASS_RTL = "is-rtl";
/** While the bubble is up: the drag's page, or the chapter a tick is for */
const CLASS_SHOWING = "is-showing";
/** The state the bar was last drawn from, which its gestures read */
let latest: ProgressState | null = null;

/** The bar's host, root, rendered element and track */
let host: HTMLElement | null = null;
let owner: Element | null = null;
let root: ReactRoot | null = null;
let bar: HTMLElement | null = null;
let track: HTMLElement | null = null;

interface ProgressView {
  vertical: boolean;
  verticalShift: number;
  rtl: boolean;
  trackWidth: string | undefined;
  nodes: ProgressNode[];
  label: Bubble | null;
  asleep: boolean;
  showing: boolean;
  scrubbing: boolean;
}

/** What the last pass saw, so the node list and the wake follow real changes */
let drawn: {
  nodes: string;
  at: number;
  total: number;
  fraction: number;
  idleMs: number;
} | null = null;
let lastView: ProgressView | null = null;
let nodeList: ProgressNode[] = [];
let widthStyle: string | undefined;

const pct = (fraction: number): string => (fraction * 100).toFixed(3) + "%";
const alongFraction = (
  vertical: boolean,
  fraction: number,
  rtl: boolean
): number => (!vertical && rtl ? 1 - fraction : fraction);
const alongStyle = (
  vertical: boolean,
  fraction: number,
  rtl: boolean
): { top?: string; left?: string } =>
  vertical
    ? { top: pct(fraction) }
    : { left: pct(alongFraction(vertical, fraction, rtl)) };
const lengthStyle = (
  vertical: boolean,
  fraction: number
): { height?: string; width?: string } =>
  vertical ? { height: pct(fraction) } : { width: pct(fraction) };

const ProgressTicks = React.memo(function ProgressTicks(props: {
  vertical: boolean;
  rtl: boolean;
  nodes: ProgressNode[];
}) {
  return (
    <div className={CLASS_NODES}>
      {props.nodes.map((node) => (
        <div
          key={node.at}
          className={CLASS_NODE}
          style={alongStyle(props.vertical, node.fraction, props.rtl)}
          data-name={node.name}
          data-at={String(node.at)}
          data-fraction={String(node.fraction)}
        />
      ))}
    </div>
  );
});

const ProgressBar = React.memo(function ProgressBar(props: ProgressView) {
  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const labelRef = React.useRef<HTMLDivElement | null>(null);
  const [measured, setMeasured] = React.useState({ half: 0, span: 0 });

  const setBar = React.useCallback((node: HTMLDivElement | null) => {
    bar = node;
  }, []);

  const setTrack = React.useCallback((node: HTMLDivElement | null) => {
    trackRef.current = node;
    track = node;
  }, []);

  const setReadFill = React.useCallback((node: HTMLDivElement | null) => {
    readFill = node;
  }, []);

  const setThumb = React.useCallback((node: HTMLDivElement | null) => {
    thumbEl = node;
  }, []);

  const label = props.label;
  const hasLabel = label !== null;
  const labelPage = label?.page ?? "";
  const labelChapter = label?.chapter ?? "";

  React.useLayoutEffect(() => {
    if (!hasLabel || !trackRef.current || !labelRef.current) return;
    const half =
      (props.vertical
        ? labelRef.current.offsetHeight
        : labelRef.current.offsetWidth) / 2;
    const span = props.vertical
      ? trackRef.current.clientHeight
      : trackRef.current.clientWidth;
    setMeasured((prev) =>
      prev.half === half && prev.span === span ? prev : { half, span }
    );
  }, [hasLabel, labelPage, labelChapter, props.vertical, props.trackWidth]);

  const labelPos = label
    ? Math.max(
        measured.half,
        Math.min(
          alongFraction(props.vertical, label.fraction, props.rtl) *
            measured.span,
          measured.span - measured.half
        )
      ).toFixed(0) + "px"
    : "0px";

  return (
    <div
      ref={setBar}
      className={cx(
        CLASS_BAR,
        props.asleep && CLASS_IDLE,
        props.vertical && CLASS_VERTICAL,
        props.rtl && CLASS_RTL,
        props.showing && CLASS_SHOWING,
        props.scrubbing && CLASS_SCRUBBING
      )}
      style={
        props.vertical && props.verticalShift > 0
          ? { transform: `translateX(-${props.verticalShift}px)` }
          : undefined
      }
    >
      <div
        ref={setTrack}
        className={CLASS_TRACK}
        style={{ width: props.trackWidth }}
        onMouseMove={onMoveOverBar}
        onMouseLeave={onLeaveTrack}
        onMouseDown={onPress}
        onPointerDown={onPointerDown}
        onPointerMove={onTouchOverBar}
      >
        <div ref={setReadFill} className={CLASS_READ} />
        <ProgressTicks
          vertical={props.vertical}
          rtl={props.rtl}
          nodes={props.nodes}
        />
        <div ref={setThumb} className={CLASS_THUMB} />
        <div
          ref={labelRef}
          className={CLASS_LABEL}
          style={props.vertical ? { top: labelPos } : { left: labelPos }}
        >
          <div className={CLASS_PAGE_WORDS}>{label?.page ?? ""}</div>
          <div className={CLASS_CHAPTER_WORDS}>{label?.chapter ?? ""}</div>
        </div>
      </div>
    </div>
  );
});

interface Bubble {
  page: string;
  chapter: string;
  fraction: number;
}

/**
 * What the bubble is saying, and where it is saying it.
 *
 * Kept here rather than worked out in every pass, because those are not the same
 * question: a pass that redrew the bubble from the reader's position drew over a
 * chapter's name the moment the pointer paused on its tick, which is what this did.
 *
 * A bubble that is taken down keeps the words it had while it fades: emptying it
 * first shows something else in the last tenth of a second, which is worse than
 * showing nothing. `showing` is the class's own up/down flag.
 */
let bubble: Bubble | null = null;
let showing = false;
let asleep = true;

/**
 * Where the pointer is along the bar, as a fraction, while it is down.
 *
 * `null` is the whole of "no drag is happening": there is no second flag to fall out
 * of step with this one.
 */
let pointer: number | null = null;
/** Which page the drag is asking for, and when the last jump was sent */
let target = 0;
let lastJump = 0;
let lastSent: number | null = null;
let activePointer: number | null = null;
let pending: number | null = null;
/** Page a released seek is holding the handle at while its debounce runs */
let heldPage: number | null = null;
/** Reader page when that debounce started, so another move discards it */
let heldFrom: number | null = null;
/** The timer that will put the bar to sleep */
let idle: number | null = null;

/**
 * The last width the pages measured.
 *
 * Kept because a screen whose pictures have not arrived measures nothing, and the bar
 * of the screen before it is a better answer than no bar at all — the reader turned a
 * page, not off. Only the first screen of a gallery has no earlier width to stand on,
 * and that one waits. See the guard in wake.
 */
let lastWidth = 0;
let verticalShift = 0;
let verticalGap: number | null = null;
let readFill: HTMLElement | null = null;
let thumbEl: HTMLElement | null = null;
let cancelScrollFrame: (() => void) | null = null;
let chapterKeySource: MangaReaderPlacedChapter[] | null = null;
let chapterKey = "";

/**
 * Whether the bar was asked for while there was nothing to draw it at.
 *
 * A turn asks the bar to say where the reader has got to, and it cannot while the new
 * pages are still on their way: a bar a point wide says nothing. So the asking is kept
 * and answered when there is a width — the bar comes out as the pages arrive, rather
 * than being left out for a turn nobody can see.
 */
let owed = false;

/**
 * Builds the bar, or updates the one on screen.
 *
 * Built on demand and sent to React on each pass; React reconciles the bar's inner
 * markup and only touches what changed, so no DOM write here can feed the observer
 * into another pass.
 *
 * @param lightbox - The lightbox element the bar belongs to.
 * @param state - Everything the bar draws from.
 * @returns The bar element, or null when there is nothing to show.
 */
export function ensureProgress(
  lightbox: Element,
  state: ProgressState
): HTMLElement | null {
  latest = state;

  // A gallery of one page has no progress to show, and a bar across the bottom of a
  // single picture is furniture with nothing to say — Stash draws its own counter
  // only for a lightbox of more than one image, for the same reason. Nothing is
  // built: an element hidden by a rule is still an element this plugin put on the
  // page, and this one has nothing to put there.
  const parent = state.total > 1 ? parentFor(lightbox) : null;
  if (state.total <= 1 || !parent) {
    if (host || bar) removeProgress(lightbox);
    return null;
  }

  if (!lightbox.querySelector(".Lightbox-footer")) {
    return owner === lightbox ? bar : null;
  }

  const barHost = host ?? build();
  if (!root) root = mountRoot(barHost);

  // React owns the lightbox's children and can take this row away with them; the
  // observer puts it back, the same way the pages' container is put back.
  place(parent);
  if (owner !== lightbox) dragClickAt = null;
  owner = lightbox;
  update(state);

  return bar ?? barHost;
}

/** Takes the bar away, with the lightbox it belonged to
 *
 * @param lightbox - The lightbox element losing its bar.
 */
export function removeProgress(lightbox: Element): void {
  const node = lightbox.querySelector("." + CLASS_BAR);
  if (node && node !== bar) {
    node.remove();
    return;
  }

  if (!host || owner !== lightbox) return;

  // A drag still in flight: the move and the release are on the *document*, so they
  // outlive the element that started them, and a bar built for the next lightbox would
  // find a hand on it that is not there — holding its width for a press that ended in
  // a gallery nobody is looking at.
  //
  // Let go of it without asking for the page it was over. A release *seeks*, and this
  // one would seek into a lightbox that is being taken apart: the reader would lay out
  // and draw a screen for a container that no longer exists, over and over.
  detachMouseDrag();
  detachPointerDrag();
  dragClickAt = null;

  stopTimers();

  root?.unmount();
  root = null;
  host.remove();
  host = null;
  owner = null;
  bar = null;
  track = null;
  readFill = null;
  thumbEl = null;
  drawn = null;
  lastView = null;
  nodeList = [];
  widthStyle = undefined;
  latest = null;
  bubble = null;
  showing = false;
  asleep = true;
  pointer = null;
  target = 0;
  lastJump = 0;
  lastSent = null;
  activePointer = null;
  pressed = false;
  onTrack = false;
  // The width remembered for the pages and the wake that was owed are both the
  // *lightbox's* rather than the session's: each is something a screen whose pictures
  // have not arrived stands on, and the screen before them was in another book — where
  // the pages may be a different size, and where the reader was looking at something
  // else. Kept, they are a bar drawn at the last book's width, or a bar that comes out
  // over a picture nobody has looked at yet — which is the state this bar is asleep in
  // the first place for.
  lastWidth = 0;
  owed = false;
  verticalShift = 0;
  verticalGap = null;
  chapterKeySource = null;
  chapterKey = "";
}

/**
 * Which way the bar runs, as the last pass was told.
 *
 * Read from the state rather than kept in a variable of its own: the mode is the
 * state's to know, and a second copy of it here is a second thing to keep in step.
 */
function vertical(): boolean {
  return latest?.vertical === true;
}

/**
 * How much of the picture area's right edge the bar stands on, in pixels.
 *
 * Zero unless the bar is the column's — a bar along the bottom takes nothing off a
 * width — and zero when it has not been drawn or measured yet, which is the answer the
 * caller acts on by leaving the whole width alone.
 *
 * The column's *fit* leaves this space, so a reader opening the column sees the whole
 * page beside the bar rather than under it — and with the same gap on the bar's far side
 * as on its near one. A zoom past the fit is free to run under it: the reader asked for
 * bigger, and the bar is a thin thing which by then is over the margin rather than over
 * the page.
 *
 * @returns The width reserved for the vertical bar and its gaps, or 0.
 */
export function barReserve(): number {
  if (!vertical() || !bar) return 0;

  const width = bar.getBoundingClientRect().width;
  if (!width) return 0;

  // The bar's own air on the side it is pinned to, mirrored on the other side of it: a
  // reader sees the same gap either side of the line rather than the page touching it on
  // one. Read from the stylesheet's `right` once, since the stylesheet stays its source.
  if (verticalGap === null) {
    verticalGap = Number.parseFloat(window.getComputedStyle(bar).right) || 0;
  }
  return width + 2 * verticalGap;
}

/** How far left the vertical bar moves from its stylesheet edge to sit beside the page
 *
 * @param areaWidth - Width of the picture area in pixels.
 * @param pageWidth - Width of the fitted page or column in pixels.
 * @param reserve - Width the vertical bar and its air take, in pixels.
 * @returns How far to shift the vertical bar left, in pixels.
 */
export function verticalBarShift(
  areaWidth: number,
  pageWidth: number,
  reserve: number
): number {
  return Math.max(0, (areaWidth - pageWidth) / 2 - reserve);
}

/**
 * Whether a drag on the bar is in progress
 *
 * @returns Whether a pointer is dragging on the bar.
 */
export function progressScrubbing(): boolean {
  return pointer !== null;
}

function cancelScheduledScroll(): void {
  cancelScrollFrame?.();
  cancelScrollFrame = null;
}

function paintFraction(fraction: number): void {
  if (!latest) return;
  const vertical = latest.vertical === true;
  if (readFill) {
    const length = lengthStyle(vertical, fraction);
    readFill.style.width = length.width ?? "";
    readFill.style.height = length.height ?? "";
  }
  if (thumbEl) {
    const along = alongStyle(vertical, fraction, latest.rtl === true);
    thumbEl.style.top = along.top ?? "";
    thumbEl.style.left = along.left ?? "";
  }
  if (drawn) drawn.fraction = fraction;
}

function pendingScrollFraction(): number | undefined {
  if (!latest || !vertical() || progressScrubbing()) return undefined;
  const fraction = latest.column?.fraction();
  if (fraction === undefined || fraction === drawn?.fraction) return undefined;
  return fraction;
}

/**
 * Draws the vertical bar from the column's current scroll offset.
 *
 * Position updates go straight to the handle and read fill on the next frame,
 * leaving React for discrete state such as waking the bar.
 */
export function refreshScrollProgress(): void {
  if (cancelScrollFrame || pendingScrollFraction() === undefined) return;

  const run = (): void => {
    cancelScrollFrame = null;
    const current = pendingScrollFraction();
    if (current === undefined) return;
    paintFraction(current);
    const wasAsleep = asleep;
    wake();
    if (asleep !== wasAsleep) redraw();
  };
  if (typeof window.requestAnimationFrame === "function") {
    const id = window.requestAnimationFrame(run);
    cancelScrollFrame = () => window.cancelAnimationFrame(id);
  } else {
    const id = window.setTimeout(run, 16);
    cancelScrollFrame = () => window.clearTimeout(id);
  }
}

/**
 * Puts the vertical bar beside the column instead of against the picture area's edge.
 *
 * The bar's default `right` gap already leaves the same air on either side of the
 * fitted column, so the adjustment is only the extra room a height-capped or narrower
 * page leaves in the middle. When the pages fill the width the shift is zero.
 *
 * @param areaWidth - Width of the picture area in pixels.
 * @param pageWidth - Width of the fitted page or column in pixels.
 * @param reserve - Width the vertical bar and its air take, in pixels.
 */
export function placeVerticalBar(
  areaWidth: number,
  pageWidth: number,
  reserve: number
): void {
  if (!vertical() || !bar) return;

  const shift = verticalBarShift(areaWidth, pageWidth, reserve);
  if (shift === verticalShift) return;

  verticalShift = shift;
  redraw();
}

/** The host the bar's React root renders into, once per lightbox */
function build(): HTMLElement {
  host = document.createElement("div");
  host.style.display = "contents";
  // Asleep to begin with: a lightbox that has just opened has said nothing yet, and a
  // bar that appears over the picture with it is a bar to be got rid of before the
  // picture can be read. What wakes it is the pointer reaching it, or a turn.
  asleep = true;
  return host;
}

/**
 * Where the bar belongs, which is a different place in each arrangement.
 *
 * Along the bottom it gets **a row of its own**, between the picture and the footer:
 * a line drawn across the bottom of the pages would be a line across the pages, so it
 * sits against the footer, in the lightbox's own column.
 *
 * Down the side it goes **into the picture area**, because that is what it is as tall
 * as — the pages themselves. An overlay, by the same argument the other way: a
 * vertical strip beside the picture would be a strip taken off the picture.
 */
function parentFor(lightbox: Element): Element | null {
  if (!vertical()) return lightbox;
  return lightbox.querySelector(SELECTOR_DISPLAY);
}

/** Puts the bar's host where this arrangement wants it */
function place(parent: Element): void {
  if (!host || host.parentNode === parent) return;

  if (parent.classList.contains("Lightbox-display")) {
    parent.appendChild(host);
    return;
  }

  const footer = parent.querySelector(".Lightbox-footer");
  if (footer) parent.insertBefore(host, footer);
  else parent.appendChild(host);
}

/** The chapter key for comparison, recomputed only when the list reference changes */
function chaptersKey(chapters: MangaReaderPlacedChapter[]): string {
  if (chapters.length === 0) return "";
  if (chapters === chapterKeySource) return chapterKey;
  chapterKeySource = chapters;
  chapterKey = chapters.map((c) => c.at + ":" + c.title).join("|");
  return chapterKey;
}

/** Derives the bar's view from a state and hands it to React */
function update(state: ProgressState): void {
  if (!root) return;

  const pageFraction = state.column?.pageFraction ?? pageFractions(state.total);
  const key =
    chaptersKey(state.chapters) +
    ":" +
    state.locale +
    (state.column ? ":" + state.column.layoutKey() : "");
  if (!drawn || drawn.nodes !== key || drawn.total !== state.total) {
    nodeList = progressNodes(state.chapters, state.total, pageFraction);
  }

  // What the pages measure, remembered whenever there is a measurement to remember:
  // a screen whose pictures are still arriving measures nothing, and the width of the
  // screen before it is the better answer. The column's bar is measured by nobody: its
  // length is the picture area's, which the stylesheet says.
  //
  // Forgotten first when the pages were cut again on this pass — the screen before it is
  // from another layout in every sense, and holding its width is how the bar came out at
  // very nearly the full length of the picture area for a moment on the way out of the
  // column, where a page *is* that wide.
  if (state.relaid) lastWidth = 0;
  if (state.width > 0) lastWidth = state.width;

  // And it is written to the track only with no pointer down. The bar's width is half
  // of what turns a pointer's x into a page, so a drag that narrowed it as it went
  // would move the pages out from under the hand that was choosing them; the drag
  // takes the width it has been holding when it is let go of, and the easing above
  // carries it there.
  if (state.vertical) widthStyle = undefined;
  else if (!pressed) {
    widthStyle = lastWidth > 0 ? Math.round(lastWidth) + "px" : undefined;
  }

  const livePage = state.currentPage();
  const held = heldPage !== null && heldFrom === livePage ? heldPage : null;
  const settled = state.column
    ? held !== null
      ? fractionOfPage(held, state.total)
      : state.column.fraction()
    : pageFraction(held ?? livePage);
  const fraction = pointer === null ? settled : pointer;

  const moved =
    drawn !== null && (drawn.at !== state.at || drawn.total !== state.total);
  const fractionChanged = drawn !== null && drawn.fraction !== fraction;
  const idleChanged = drawn !== null && drawn.idleMs !== state.idleMs;
  drawn = {
    nodes: key,
    at: state.at,
    total: state.total,
    fraction,
    idleMs: state.idleMs,
  };

  // A tick's name is about where the reader was, and the book can move under a
  // pointer that has not — the bar's width changes with the screen. Then the bubble
  // is about a chapter nobody is pointing at, and no mouse event is coming to say so.
  //
  // Not while a pointer is down, though: a drag's jump *is* the book moving, and this
  // is what a drag landing on the page it was going to would take its own bubble away
  // with — which is what it did, whenever a pointer stopped to let a jump arrive.
  if (moved && !pressed) showing = false;

  // A bar with something new to say comes back: the reader who turned a page is
  // looking at the pages, and the bar is how they see where that was.
  //
  // Two things ask for it that are not a turn, and both are asked here because this is
  // where there is a width to draw the bar at. One is the wake that was owed — an asking
  // that arrived when there was nothing to draw it with. The other is the setting with no
  // clock in it: a reader who has said the bar never goes away has said they want a bar,
  // so it is up from the first pass rather than waiting for something to happen. That is
  // the one setting under which "a lightbox that has just opened has said nothing yet"
  // does not apply: a bar that is never dismissed is not one to be dismissed before the
  // picture can be read either.
  if (
    (owed || state.idleMs === PROGRESS_NEVER) &&
    (state.vertical || state.width > 0)
  ) {
    owed = false;
    wake();
  } else if (moved || fractionChanged || (idleChanged && !asleep)) {
    wake();
  }

  const view: ProgressView = {
    vertical: state.vertical,
    verticalShift,
    rtl: state.rtl,
    trackWidth: widthStyle,
    nodes: nodeList,
    label: bubble,
    asleep,
    showing,
    scrubbing: pressed,
  };
  const sameView =
    lastView !== null &&
    (Object.keys(view) as Array<keyof ProgressView>).every((key) =>
      Object.is(lastView?.[key], view[key])
    );
  if (!sameView) {
    lastView = view;
    flushSyncWork(() => {
      root?.render(<ProgressBar {...view} />);
    });
  }
  paintFraction(fraction);
}

/**
 * The pointer moving over the bar: awake, and either on a tick or not.
 *
 * One listener for the whole row rather than one per tick, because "the pointer is no
 * longer on that tick" is a question a tick cannot answer once it has been redrawn
 * under a pointer that has not moved and is no longer over it: nothing tells it.
 */
function onMoveOverBar(event: React.SyntheticEvent): void {
  // The pointer is on the line, which is a fact one of the clock's settings is about —
  // see PROGRESS_HOLD_MS. Set before waking, since waking is what reads it.
  onTrack = true;

  // A drag has a bubble of its own, and the pointer crossing a tick on its way is not
  // a reason to change it: what a drag says is where it is going, not which chapter
  // it happens to be passing over.
  if (!pressed) {
    const tick = tickUnder(event.target);
    if (!tick) {
      showing = false;
    } else {
      const chapter = tick.dataset?.name || "";
      if (!(showing && bubble?.chapter === chapter)) {
        bubble = {
          page: "",
          chapter,
          fraction: Number(tick.dataset?.fraction || 0),
        };
        showing = true;
      }
    }
  }

  wake();
  redraw();
}

/** A finger moving along the line: on it, awake, and over whatever tick it is over */
function onTouchOverBar(event: React.PointerEvent): void {
  if (event.pointerType === "mouse") return;
  onMoveOverBar(event);
}

/** The pointer left the line: the bubble goes, unless a drag is holding it */
function onLeaveTrack(): void {
  onTrack = false;
  if (!pressed) showing = false;

  // With no lingering allowed the pointer *is* the bar's visibility: it leaves, and the
  // bar goes with it. Every other setting has a clock to wait on instead — see wake.
  syncHoldVisibility();
  redraw();
}

function syncHoldVisibility(): void {
  if (latest?.idleMs === PROGRESS_HOLD_MS) {
    asleep = !(onTrack || pressed);
  }
}

/**
 * The tick a pointer is on, if it is on one.
 *
 * The whole height of the track counts, since that is the box a tick answers to: a
 * reader aiming at a chapter aims at the place, not at the four pixels of it that are
 * painted.
 */
function tickUnder(target: EventTarget | null): HTMLElement | null {
  const node = target as HTMLElement | null;
  return node?.classList?.contains(CLASS_NODE) ? node : null;
}

/** Puts the bubble up, or moves it: what it says is decided by whoever calls this */
function setBubble(next: Bubble): void {
  bubble = next;
  showing = true;
}

/** Takes the bubble down, leaving it the words it had to fade out with */
function takeBubbleDown(): void {
  if (!showing) return;

  showing = false;
  redraw();
}

/** Brings the bar back, and starts the clock that will put it away again */
function wake(): void {
  if (!root) return;

  // Nothing measured yet: the pages are still on their way, and a bar a point wide is
  // worse than no bar — least of all here, where there is no earlier width to stand
  // on. The row keeps its place so the picture does not move; what brings the bar out
  // is the pass an image's own `load` asks for. See the load listener in reader-render.ts.
  //
  // The column's bar is never in that position: nothing about it is measured, so
  // there is always something to draw it at.
  if (!vertical() && lastWidth <= 0) {
    asleep = true;
    owed = true;
    return;
  }

  // Whatever clock was running goes, because the reader can move this setting while the
  // bar is out — and a clock set under the old one would put the bar away under the new.
  if (idle !== null) {
    window.clearTimeout(idle);
    idle = null;
  }

  const idleMs = latest?.idleMs ?? PROGRESS_IDLE_MS;

  // No lingering, so no clock: the pointer is what has this bar out, and a turn that
  // called this is a turn that would be showing a bar to nobody. See onLeaveTrack, which
  // is the other half of it.
  if (idleMs === PROGRESS_HOLD_MS) {
    syncHoldVisibility();
    return;
  }

  asleep = false;

  // …and the other end: out, and out it stays.
  if (idleMs === PROGRESS_NEVER) return;

  idle = window.setTimeout(() => {
    idle = null;
    asleep = true;
    redraw();
  }, idleMs);
}

function cancelPending(): void {
  if (pending !== null) window.clearTimeout(pending);
  pending = null;
  heldPage = null;
  heldFrom = null;
}

function stopTimers(): void {
  if (idle !== null) window.clearTimeout(idle);
  idle = null;
  cancelPending();
  cancelScheduledScroll();
}

function currentPage(): number {
  if (!latest) return 0;
  return latest.currentPage();
}

function sendSeek(page: number): void {
  lastJump = Date.now();
  lastSent = page;
  latest?.handlers.onSeek(page);
}

/**
 * Holds the handle on a released page and runs its seek after a short debounce.
 *
 * A new press cancels the timer through cancelPending, and a move from another
 * input while the timer is out means this target is no longer wanted.
 *
 * @param page - Page the handle stays on while the debounce runs.
 * @param run - The seek to send once the debounce expires.
 */
function holdReleasedSeek(page: number, run: () => void): void {
  const from = currentPage();
  heldPage = page;
  heldFrom = from;
  pending = window.setTimeout(() => {
    pending = null;
    const same = currentPage() === from;
    heldPage = null;
    heldFrom = null;
    if (same) {
      run();
      lastSent = null;
    }
  }, RELEASE_SEEK_MS);
}

/** Whether a pointer is down on the bar */
let pressed = false;
/** Where the press started, while small movement is still a click rather than a drag */
let pressOrigin: { x: number; y: number } | null = null;

/**
 * Whether the pointer is on the bar's line at all.
 *
 * Kept because one of the clock's settings is about exactly that — see PROGRESS_HOLD_MS,
 * where the pointer is the whole of the bar's visibility. Written in three places, all of
 * them pointer events on the track: a move over it, a leave, and a press that landed on it
 * without a move first.
 */
let onTrack = false;

/**
 * Where a pointer is along the track, as a fraction of its length.
 *
 * The one place the axis has to be chosen twice: which of the pointer's two
 * coordinates is the one along the bar, and which of the box's two extents it is a
 * fraction of. Everything above this line is the same arithmetic either way, which is
 * what makes the two arrangements one bar rather than two.
 */
function fractionAt(event: { clientX: number; clientY: number }): number {
  if (!track) return 0;

  const rect = track.getBoundingClientRect();
  const isVertical = vertical();
  const span = isVertical
    ? rect.height || track.clientHeight || 1
    : rect.width || track.clientWidth || 1;
  const raw = isVertical
    ? (event.clientY - rect.top) / span
    : (event.clientX - rect.left) / span;

  return Math.min(
    Math.max(alongFraction(isVertical, raw, latest?.rtl === true), 0),
    1
  );
}

function onPress(event: React.MouseEvent<HTMLDivElement>): void {
  if (event.button !== 0 || !track) return;

  pressAt(event);
  document.addEventListener("mousemove", onMove);
  document.addEventListener("mouseup", onRelease);
}

/**
 * The press itself, for whichever kind of pointer made it.
 *
 * Split out because a finger and a mouse ask for the same thing on the line and only
 * differ in how the drag that follows is tracked: the mouse's move and release are
 * mouse events on the document, a finger's are pointer events. What a press *means* —
 * a tick is that chapter, anywhere else goes to where it landed — is here, once.
 */
function pressAt(event: React.MouseEvent<HTMLDivElement>): void {
  if (!track) return;

  event.preventDefault();
  event.stopPropagation();
  dragClickAt = null;

  // A press on the line is on it, whether or not a move was seen first: a hand that lands
  // and drags has not been anywhere else, and the setting with no lingering in it would
  // otherwise put the bar away under the drag that is using it.
  onTrack = true;

  pressed = true;
  lastSent = null;
  cancelPending();

  // A press on a chapter's tick is that chapter, and it goes on the press: the same
  // rule as a press anywhere else on the line, which goes to where it landed. What is
  // different is what the bubble says — the name it already had, until the pointer
  // moves and the drag has something of its own to say.
  pressOrigin = { x: event.clientX, y: event.clientY };
  const tick = tickUnder(event.target);
  if (tick) {
    const fraction = Number(tick.dataset?.fraction || 0);
    target = Number(tick.dataset?.at || 0);
    pointer = fraction;
    // Said here as well as on the hover, because a finger never hovers: a press that
    // arrived without one would otherwise be a jump to a chapter that says nothing.
    setBubble({ page: "", chapter: tick.dataset?.name || "", fraction });
    sendSeek(target);
    redraw();
  } else {
    // Whatever the pointer was over, it is dragging now.
    scrubTo(fractionAt(event));
  }
}

/**
 * A finger on the line, and the drag that follows it.
 *
 * The same press and the same scrub as the mouse's, tracked on the document as pointer
 * events so it survives a finger leaving the line. A mouse is left to its own three
 * listeners — this one returns for it, so a press with a mouse is not handled twice.
 */
function onPointerDown(event: React.PointerEvent<HTMLDivElement>): void {
  if (event.pointerType === "mouse" || !track || activePointer !== null) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  activePointer = event.pointerId;
  pressAt(event);

  document.addEventListener("pointermove", onPointerMove);
  document.addEventListener("pointerup", onPointerRelease);
  document.addEventListener("pointercancel", onPointerRelease);
}

function onPointerMove(event: Event): void {
  const move = event as PointerEvent;
  if (move.pointerType === "mouse" || move.pointerId !== activePointer) return;
  onMove(event);
}

function detachPointerDrag(): void {
  document.removeEventListener("pointermove", onPointerMove);
  document.removeEventListener("pointerup", onPointerRelease);
  document.removeEventListener("pointercancel", onPointerRelease);
}

function onPointerRelease(event: Event): void {
  const up = event as PointerEvent;
  if (up.pointerType === "mouse" || up.pointerId !== activePointer) return;

  activePointer = null;
  detachPointerDrag();
  onTrack = false;
  finishDrag(up.type !== "pointercancel", up.timeStamp);
}

function onMove(event: Event): void {
  if (!pressed) return;
  const move = event as MouseEvent;
  if (
    pressOrigin &&
    Math.abs(move.clientX - pressOrigin.x) <= CLICK_SLOP_PX &&
    Math.abs(move.clientY - pressOrigin.y) <= CLICK_SLOP_PX
  ) {
    return;
  }
  pressOrigin = null;
  scrubTo(fractionAt(move));
}

function detachMouseDrag(): void {
  document.removeEventListener("mousemove", onMove);
  document.removeEventListener("mouseup", onRelease);
}

function onRelease(event: Event): void {
  detachMouseDrag();
  finishDrag(true, event.timeStamp);
}

/**
 * The pointer moved: the handle follows it, and the jump is what waits.
 *
 * Two speeds, deliberately — see the note at the top of the file. The handle is
 * drawn here on every event; the jump is the part held to PROGRESS_SCRUB_MS.
 */
function scrubTo(fraction: number): void {
  pointer = fraction;
  const column = latest?.column;
  const total = latest?.total ?? 1;
  target = column
    ? column.scrollToFraction(fraction)
    : pageAtFraction(fraction, total);

  setBubble({
    page: target >= 0 ? target + 1 + " / " + total : "",
    chapter: target >= 0 ? latest?.chapterNameAt(target) || "" : "",
    fraction,
  });
  redraw();
  cancelPending();

  // The column's own seek handles loaded and unloaded targets alike.
  if (column) return;

  // Already over the page the book is open at — which for a two-page screen is
  // either of its pages, so a drag across a pair asks for nothing — or already sent.
  if (!latest || target === currentPage() || target === lastSent) return;
  // A page whose chunk is not in hand waits for the release: fetching every chunk a
  // long drag crosses would queue several heavy queries on a large image list.
  if (!latest.readyAt(target)) return;

  const since = Date.now() - lastJump;
  if (since >= PROGRESS_SCRUB_MS) {
    sendSeek(target);
  } else {
    const scheduled = target;
    pending = window.setTimeout(() => {
      pending = null;
      sendSeek(scheduled);
    }, PROGRESS_SCRUB_MS - since);
  }
}

/** How long after a column drag's release its manufactured click may arrive */
const PROGRESS_DRAG_CLICK_GRACE_MS = 500;
/** Release time of a column drag, while the click that may follow belongs to it */
let dragClickAt: number | null = null;

/**
 * Whether this click is the one a drag on the column's bar manufactures after its
 * release.
 *
 * The column's bar lives inside the display, so a drag that starts on the bar and
 * ends over blank space produces a click whose target is the display (the common
 * ancestor of the two ends), which the reader would take for a click on the
 * letterbox and close the lightbox. The drag has already done its work, so the
 * click is consumed once.
 *
 * @param event - The click being checked
 * @returns Whether the click belonged to a just-released bar drag
 */
export function consumeProgressDragClick(event: Event): boolean {
  if (dragClickAt === null) return false;
  const age = event.timeStamp - dragClickAt;
  dragClickAt = null;
  return age >= 0 && age < PROGRESS_DRAG_CLICK_GRACE_MS;
}

/** Forgets a pending column-drag click, for a new press on the pages */
export function clearProgressDragClick(): void {
  dragClickAt = null;
}

/** Letting go: the handle settles on the page the reader chose, and stays there */
function finishDrag(seek: boolean, releasedAt: number): void {
  cancelPending();

  const column = latest?.column;
  lastJump = Date.now();
  pressed = false;
  pointer = null;
  if (seek && column) dragClickAt = releasedAt;
  if (column) {
    if (column.deferSettle && latest && !latest.readyAt(target)) {
      holdReleasedSeek(target, () => column.settle());
    } else {
      column.settle();
    }
  } else if (seek && target !== currentPage()) {
    if (latest && !latest.readyAt(target)) {
      holdReleasedSeek(target, () => sendSeek(target));
    } else {
      sendSeek(target);
    }
  }
  lastSent = null;
  syncHoldVisibility();
  // The drag is over, so its bubble is too: what it was saying was where the drag was
  // going, and the reader has arrived.
  takeBubbleDown();
  redraw();
}

/** Draws the bar again from the state it was last given */
function redraw(): void {
  if (latest) update(latest);
}
