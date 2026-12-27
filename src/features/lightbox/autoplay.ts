/**
 * Auto-play for the reader: pages turn on an interval in the screen modes, and the
 * column scrolls continuously in scroll mode.
 *
 * **Session state, not a setting.** Whether auto-play is running belongs to the open
 * lightbox, like Stash's own slideshow button; the interval and speed are stored per
 * mode beside the rest of the reader's settings. Closing the lightbox or leaving the
 * page stops it, and opening another one starts with it off.
 *
 * **The screen modes count from the settled screen, not from the turn.** The next
 * turn is scheduled when the newly drawn screen is on show and its arrival animation
 * has finished (see autoPlayScreenReady, called from draw), so a page whose images
 * are still arriving or whose turn animation is still running is not skipped over.
 * With pause on interaction off, manual turns go through the same draw and reset the
 * countdown, as Stash's slideshow resets its timer on a manual turn.
 *
 * **The column is scrolled a frame at a time.** requestAnimationFrame advances the
 * position by the configured pixels per second, and the reader's normal scroll
 * handler follows the place, header and progress bar. Browsers round scrollTop to
 * whole pixels, so the fractional remainder of each step is carried by a transform
 * on the column's rows layer: slow speeds scroll smoothly instead of jumping a
 * pixel at a time, and one composited layer moves instead of repainting every row.
 * A windowed image list is not at the end of the book just because the loaded window
 * ends: the loop waits for the next chunk rather than stopping there.
 *
 * **Manual interaction is the reader's choice.** By default any manual action on the
 * pages pauses playback. With that setting off, the screen modes keep playing, and
 * the column yields while the reader scrolls and resumes once the input goes idle so
 * the two never fight over the scroll position.
 *
 * @packageDocumentation
 */
import {
  readSettings,
  readerAutoPlayInterval,
  readerAutoScrollSpeed,
  type MangaReaderSettings,
} from "@/core/settings/reader";
import {
  clearColumnOffset,
  columnScrollMax,
  setColumnOffset,
} from "./layout/scroll";
import { ensurePageLoaded, isWindowed, pageBase, pageTotal } from "./paged";
import { current, step, wanted } from "./reader-gallery";
import { turnBy } from "./reader-input";
import { redrawChrome } from "./reader-render";
import { reader } from "./reader-state";

/** Largest frame interval counted toward a scroll step, in milliseconds. */
const MAX_FRAME_MS = 100;
/** How often a windowed list held at its loaded bottom asks for the next chunk, in milliseconds. */
const CHUNK_RETRY_MS = 1000;
/** How long the column yields before resuming after manual scrolling, in milliseconds. */
const SCROLL_YIELD_MS = 300;
/** Fallback frame delay where requestAnimationFrame is unavailable, in milliseconds. */
const FALLBACK_FRAME_MS = 16;

let playing = false;
let turnTimer: number | null = null;
let scrollFrame: number | null = null;
let scrollResumeTimer: number | null = null;
let lastFrameAt: number | null = null;
let scrollPosition: number | null = null;
let lastChunkRequestAt = 0;
let playSession = 0;

/**
 * Whether auto-play is running.
 *
 * @returns True while the reader is playing
 */
export function isAutoPlaying(): boolean {
  return playing;
}

function screenMode(): boolean {
  return readSettings().readingMode !== "scroll";
}

function screenSettled(): boolean {
  return reader.awaiting < 0 && !reader.animating;
}

function clockNow(): number {
  return typeof performance !== "undefined" &&
    typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function requestFrame(callback: (now: number) => void): number {
  if (typeof window.requestAnimationFrame === "function") {
    return window.requestAnimationFrame(callback);
  }
  return window.setTimeout(() => callback(clockNow()), FALLBACK_FRAME_MS);
}

function cancelFrame(handle: number): void {
  if (typeof window.cancelAnimationFrame === "function") {
    window.cancelAnimationFrame(handle);
    return;
  }
  window.clearTimeout(handle);
}

function clearTurnTimer(): void {
  if (turnTimer !== null) window.clearTimeout(turnTimer);
  turnTimer = null;
}

function cancelScrollFrame(): void {
  if (scrollFrame !== null) cancelFrame(scrollFrame);
  scrollFrame = null;
  lastFrameAt = null;
  scrollPosition = null;
  if (scrollResumeTimer !== null) window.clearTimeout(scrollResumeTimer);
  scrollResumeTimer = null;
  clearColumnOffset();
}

function scheduleTurn(): void {
  clearTurnTimer();
  if (!playing || !screenMode()) return;
  const delay = readerAutoPlayInterval(readSettings());
  turnTimer = window.setTimeout(() => {
    turnTimer = null;
    turnPage();
  }, delay);
}

function turnPage(): void {
  if (!playing || !screenMode()) return;
  const lightbox = reader.root;
  if (!lightbox || !wanted()) {
    stopAutoPlay();
    return;
  }
  const gallery = current();
  if (!gallery) {
    scheduleTurn();
    return;
  }
  if (reader.place < 0 || !screenSettled()) return;
  turnBy(lightbox, 1, true);
}

/** Asks for the windowed list's next chunk when the column is held at its loaded bottom */
function requestNextChunk(
  gallery: NonNullable<ReturnType<typeof current>>,
  next: number,
  now: number
): void {
  if (now - lastChunkRequestAt < CHUNK_RETRY_MS) return;
  lastChunkRequestAt = now;
  const session = playSession;
  ensurePageLoaded(
    gallery,
    next,
    () => {
      if (reader.root) step();
    },
    (error) => {
      if (!playing || session !== playSession || current() !== gallery) {
        return;
      }
      console.error("[mangaReader] could not load the next page chunk:", error);
      pauseAutoPlay();
    }
  );
}

function runScrollFrame(now: number): void {
  scrollFrame = null;
  if (!playing) return;
  if (screenMode()) {
    scheduleTurn();
    return;
  }
  const lightbox = reader.root;
  const container = reader.container;
  const gallery = current();
  if (!lightbox || !wanted()) {
    stopAutoPlay();
    return;
  }
  if (!container || !gallery) {
    scrollFrame = requestFrame(runScrollFrame);
    return;
  }

  const at = Number.isFinite(now) ? now : clockNow();
  const previous = lastFrameAt;
  lastFrameAt = at;
  const actualTop = container.scrollTop || 0;
  if (scrollPosition === null) {
    scrollPosition = actualTop;
  } else if (Math.abs(actualTop - scrollPosition) > 1.5) {
    // The browser rounds scrollTop, and layout changes (a page chunk landing or a
    // zoom) can move it: follow the real position when it is more than that.
    scrollPosition = actualTop;
  }
  if (previous === null) {
    scrollFrame = requestFrame(runScrollFrame);
    return;
  }

  const elapsed = Math.min(Math.max(at - previous, 0), MAX_FRAME_MS);
  const max = columnScrollMax(container);
  const top = scrollPosition;
  if (top >= max - 0.5) {
    if (actualTop !== max) container.scrollTop = max;
    const loadedEnd = pageBase(gallery) + gallery.pages.length;
    if (isWindowed(gallery) && loadedEnd < pageTotal(gallery)) {
      scrollPosition = max;
      setColumnOffset(container, 0);
      requestNextChunk(gallery, loadedEnd, at);
      scrollFrame = requestFrame(runScrollFrame);
      return;
    }
    pauseAutoPlay();
    return;
  }

  const speed = readerAutoScrollSpeed(readSettings());
  const next = Math.min(max, top + (speed * elapsed) / 1000);
  scrollPosition = next;
  const whole = Math.round(next);
  const offset = whole - next;
  if (actualTop !== whole) container.scrollTop = whole;
  setColumnOffset(container, offset);
  scrollFrame = requestFrame(runScrollFrame);
}

function startScroll(): void {
  if (!playing || screenMode()) return;
  scrollFrame = requestFrame(runScrollFrame);
}

function beginPlayback(): void {
  clearTurnTimer();
  cancelScrollFrame();
  lastChunkRequestAt = 0;
  if (screenMode()) {
    if (screenSettled()) scheduleTurn();
    return;
  }
  startScroll();
}

/**
 * Starts auto-play from where the reader is now.
 */
export function startAutoPlay(): void {
  if (playing) return;
  playing = true;
  playSession += 1;
  beginPlayback();
}

/**
 * Stops auto-play and its timers without touching the header.
 *
 * @returns Whether playback was running
 */
export function stopAutoPlay(): boolean {
  const was = playing;
  playing = false;
  clearTurnTimer();
  cancelScrollFrame();
  return was;
}

/**
 * Stops auto-play and redraws the header's play button.
 */
export function pauseAutoPlay(): void {
  if (!playing) return;
  stopAutoPlay();
  redrawChrome();
}

/**
 * Starts or stops auto-play, redrawing the header's play button.
 */
export function toggleAutoPlay(): void {
  if (playing) stopAutoPlay();
  else startAutoPlay();
  redrawChrome();
}

function yieldScrollPlayback(): void {
  if (scrollFrame !== null) {
    cancelScrollFrame();
  } else if (scrollResumeTimer !== null) {
    window.clearTimeout(scrollResumeTimer);
  } else {
    clearColumnOffset();
  }
  scrollResumeTimer = window.setTimeout(() => {
    scrollResumeTimer = null;
    startScroll();
  }, SCROLL_YIELD_MS);
}

/**
 * A manual interaction with the pages. Pauses playback when the setting asks for it;
 * otherwise the column yields briefly so the reader's scrolling wins, then resumes.
 */
export function noteManualInteraction(): void {
  if (!playing) return;
  const settings = readSettings();
  if (settings.pauseOnInteraction) {
    pauseAutoPlay();
    return;
  }
  if (settings.readingMode === "scroll") yieldScrollPlayback();
}

/**
 * Cancels the pending turn while a new screen is drawn or a chunk is in flight.
 */
export function holdAutoPlay(): void {
  if (playing) clearTurnTimer();
}

/**
 * A screen has been drawn and is on show, so the next turn's countdown can begin.
 */
export function autoPlayScreenReady(): void {
  scheduleTurn();
}

/**
 * A settings change that affects playback: a new reading mode restarts playback in
 * that mode, and a new interval resets the screen-mode countdown. Speed is read by
 * the scroll loop itself, so it needs no restart.
 *
 * @param next - The settings that changed
 */
export function autoPlaySettingsChanged(
  next: Partial<MangaReaderSettings>
): void {
  if (!playing) return;
  if ("readingMode" in next) {
    beginPlayback();
    return;
  }
  if (screenMode() && "autoPlayIntervalMs" in next) {
    if (screenSettled()) scheduleTurn();
  }
}

/**
 * A turn could not move the reader and nothing is loading: forward playback stops.
 *
 * @param direction - The turn direction that was blocked
 */
export function autoPlayTurnBlocked(direction: 1 | -1): void {
  if (direction === 1) pauseAutoPlay();
}
