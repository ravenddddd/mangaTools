/**
 * Reader rendering: keeps Stash's lightbox DOM, chrome and progress in sync with reader state.
 *
 * @packageDocumentation
 */
import { getLocale } from "@/i18n";
import { chapterAt } from "@/features/chapters/chapters";
import { watchChapters } from "@/features/chapters/chapters-write";
import { ensureChrome, removeChrome } from "./chrome/chrome";
import type { ChromeHandlers, ChromeState } from "./chrome/types";
import { chapterNameIn } from "./chrome/chapter-name";
import { syncFooter } from "./chrome/footer";
import {
  CLASS_ARROWS_HIDDEN,
  CLASS_CHROME,
  applyChromeModes,
  removeChromeModes,
} from "./chrome/reveal";
import {
  CLASS_BAR,
  barReserve,
  ensureProgress,
  placeVerticalBar,
  progressScrubbing,
  refreshScrollProgress,
  removeProgress,
} from "./chrome/progress";
import {
  CLASS_ACTIVE,
  CLASS_FIT_ORIGINAL,
  CLASS_FIT_WIDTH,
  CLASS_LTR,
  CLASS_SCALE_UP,
  CLASS_SIDE_LEFT,
  CLASS_SIDE_RIGHT,
  CLASS_SINGLE,
  CLASS_SPREAD,
  CLASS_TAKEOVER,
  CLASS_ZOOMED,
  MAX_REINSERTS,
} from "./reader";
import {
  CLASS_PAGE,
  CLASS_SCREEN,
  decodedImage,
  mountStage,
  pageSpan,
  renderStage,
  unmountStage,
} from "./stage";
import { hideLoading, showLoading } from "./loading";
import {
  autoPlayScreenReady,
  autoPlaySettingsChanged,
  holdAutoPlay,
  isAutoPlaying,
  noteManualInteraction,
  stopAutoPlay,
  toggleAutoPlay,
} from "./autoplay";
import {
  type FlipPages,
  type PageCurlHandle,
  playPageCurl,
  releasePageCurlResources,
} from "./animation/page-curl";
import {
  current,
  ensurePlace,
  failGallery,
  laidOut,
  pairingKey,
  placeForGallery,
  resetListPageSync,
  step,
  syncListPage,
  unclaim,
  wanted,
} from "./reader-gallery";

import { reader } from "./reader-state";
import {
  ensurePageLoaded,
  imageAt,
  isImageSourceId,
  isWindowed,
  pageAt,
  pageBase,
  pageReady,
  pageTotal,
} from "./paged";
import type { MangaReaderGallery } from "./types";
import type {
  MangaReaderAnimation,
  MangaReaderSettings,
} from "@/core/settings/reader";
import type { MangaReaderScreen } from "./layout/spreads";
import { pageUrl, screenAt, singleSide } from "./layout/spreads";
import {
  animationDuration,
  readSettings,
  readerFit,
  readerFitMode,
  turnsLeft,
} from "@/core/settings/reader";
import { saveReaderSettings } from "@/core/store";
import {
  CLASS_SCROLL,
  CLASS_SCROLLING,
  buildColumn,
  columnLayoutVersion,
  columnOverflows,
  columnPageAt,
  columnPageScrollFraction,
  columnScrolled,
  columnFitChanged,
  columnScrollFraction,
  columnWidth,
  columnZoom,
  forgetColumn,
  rowOffset,
  scrollColumnTo,
  scrollColumnToFraction,
  setColumnWidth,
  setColumnZoom,
} from "./layout/scroll";
import {
  SELECTOR_DISPLAY,
  lightboxIsLoading,
  pressEscape,
} from "./stash/stash-lightbox";
import { clampPan, centred, fitView, isZoomed } from "./layout/zoom";
import {
  cancelGestures,
  onNavClick,
  onSpreadClick,
  onSpreadPress,
  onSpreadWheel,
  onTouchDown,
  pictureWidth,
  seekTo,
  zoomColumnTo,
} from "./reader-input";

/** Puts the reading direction on the container */
function applyDirection(container: HTMLElement): void {
  container.classList.toggle(CLASS_LTR, readSettings().direction === "ltr");
}

/** Puts the screen fit mode on the container, for the stylesheet to size pages */
function applyFit(container: HTMLElement): void {
  const settings = readSettings();
  const screen = settings.readingMode !== "scroll";
  const fit = readerFit(settings);
  const width = screen && fit.mode === "width";
  const original = screen && fit.mode === "original";
  const scaleUp = screen && fit.scaleUp;
  if (
    container.classList.contains(CLASS_FIT_WIDTH) === width &&
    container.classList.contains(CLASS_FIT_ORIGINAL) === original &&
    container.classList.contains(CLASS_SCALE_UP) === scaleUp
  ) {
    return;
  }
  container.classList.toggle(CLASS_FIT_WIDTH, width);
  container.classList.toggle(CLASS_FIT_ORIGINAL, original);
  container.classList.toggle(CLASS_SCALE_UP, scaleUp);
  if (screen && reader.container === container) {
    reader.view = centred(reader.view);
    applyView();
  }
}

/**
 * Puts a lone page on its half of the spread for the page-turn animation, and
 * centres it everywhere else.
 */
function applySide(
  container: HTMLElement,
  gallery: MangaReaderGallery | null,
  at: number
): void {
  const settings = readSettings();
  const side =
    settings.readingMode === "double" &&
    settings.animation === "flip" &&
    screenAnimation(settings) === "flip" &&
    gallery
      ? singleSide(
          gallery.screens,
          at,
          settings.direction === "ltr" ? "ltr" : "rtl",
          settings.detectSpreads !== false
        )
      : null;
  container.classList.toggle(CLASS_SIDE_LEFT, side === "left");
  container.classList.toggle(CLASS_SIDE_RIGHT, side === "right");
}

interface SyncSnapshot {
  lightbox: Element;
  pages: MangaReaderGallery["pages"];
  screens: MangaReaderGallery["screens"];
  chapters: MangaReaderGallery["chapters"];
  pairedWith: string;
  place: number;
  scrollTo: number | null;
  at: number;
  shownAt: number;
  awaiting: number;
  opening: boolean;
  settings: MangaReaderSettings;
  zoomed: boolean;
  locale: string;
  viewport: string;
  fullscreen: boolean;
  container: HTMLElement | null;
  containerConnected: boolean;
  containerChildren: number;
  chromePresent: boolean;
  progressPresent: boolean;
  takeover: boolean;
  active: boolean;
}

let lastSync: SyncSnapshot | null = null;
let measureScheduled = false;

function captureSync(
  lightbox: Element,
  gallery: MangaReaderGallery,
  settings: MangaReaderSettings,
  at: number
): SyncSnapshot {
  return {
    lightbox,
    pages: gallery.pages,
    screens: gallery.screens,
    chapters: gallery.chapters,
    pairedWith: gallery.pairedWith,
    place: reader.place,
    scrollTo: reader.scrollTo,
    at,
    shownAt: reader.shownAt,
    awaiting: reader.awaiting,
    opening: reader.opening,
    settings,
    zoomed: zoomedNow(),
    locale: getLocale(),
    viewport: window.innerWidth + "x" + window.innerHeight,
    fullscreen: document.fullscreenElement !== null,
    container: reader.container,
    containerConnected:
      !!reader.container && lightbox.contains(reader.container),
    containerChildren: reader.container?.childElementCount ?? -1,
    chromePresent: lightbox.querySelector("." + CLASS_CHROME) !== null,
    progressPresent: lightbox.querySelector("." + CLASS_BAR) !== null,
    takeover: lightbox.classList.contains(CLASS_TAKEOVER),
    active: lightbox.classList.contains(CLASS_ACTIVE),
  };
}

function sameSync(a: SyncSnapshot, b: SyncSnapshot): boolean {
  return (Object.keys(a) as Array<keyof SyncSnapshot>).every((key) =>
    Object.is(a[key], b[key])
  );
}

/** Whether two re-cut screens still show the same pages in the same places */
function sameScreen(
  a: MangaReaderScreen | undefined,
  b: MangaReaderScreen | undefined
): boolean {
  return (
    a !== undefined &&
    b !== undefined &&
    a.start === b.start &&
    a.pages.length === b.pages.length &&
    a.pages.every((page, index) => page.id === b.pages[index].id)
  );
}

/**
 * Reconciles the reader UI with the current gallery and state.
 *
 * @param lightbox - The lightbox element to reconcile
 * @param silent - Whether to draw without an arrival animation
 */
export function sync(lightbox: Element, silent = false): void {
  const gallery = current();
  if (!gallery) return;
  if (reader.abandoned) return;
  if (!wanted()) return;

  // A lightbox that is fetching or swapping shows a spinner *instead of* its header
  // and its carousel, and that is not a lightbox this plugin cannot follow — it is one
  // that is busy. What is on screen is still the screen the reader is on, so nothing
  // is drawn, nothing is decided, and the next pass finds it back.
  if (lightboxIsLoading(lightbox)) return;

  // Where the reader is, once: the lightbox says which image it is showing, and this
  // plugin's pages say where that image is. After this the position is this plugin's
  // own — a turn moves it, a chapter sets it, and Stash's index is never asked again.
  // The screens are a function of the settings, so a gallery laid out under other ones
  // is laid out again here rather than drawn the old way — including one fetched
  // earlier in the session and opened again after a switch was moved.
  //
  // `relaid` is that fact carried down to the bar, which is the one other thing on the
  // page that is *measured* from the pages — see progressState, where it says that what
  // is in the picture area belongs to a layout that is no longer the one on show.
  let relaid = false;
  let quietWindow = false;
  if (gallery.pairedWith !== pairingKey()) {
    gallery.screens = laidOut(gallery.pages, pageBase(gallery));
    gallery.pairedWith = pairingKey();
    gallery.rescreens = false;
    reader.shownAt = -1;
    relaid = true;
  } else if (gallery.rescreens) {
    const previous = gallery.screens;
    const shownBefore = reader.shownAt;
    gallery.screens = laidOut(gallery.pages, pageBase(gallery));
    gallery.rescreens = false;
    const old = shownBefore >= 0 ? previous[shownBefore] : undefined;
    if (old && !sameScreen(old, gallery.screens[shownBefore])) {
      reader.shownAt = -1;
      quietWindow = screenAt(previous, reader.place) === shownBefore;
    }
  }

  if (reader.place < 0) {
    ensurePlace(gallery, lightbox);

    if (reader.place < 0) {
      console.error(
        "[mangaReader] the lightbox is showing an image this plugin did not read, so " +
          "the spread view cannot follow it — turning itself off"
      );
      deactivate();
      return;
    }
  }

  // The header's static controls can be drawn as soon as the gallery data is in,
  // even while the current page chunk is still arriving.
  const settings = readSettings();
  const scrolling = settings.readingMode === "scroll";
  syncListPage(gallery, lightbox, scrolling);
  const chromeModesChanged = applyChromeState(lightbox, gallery, settings);

  if (
    !ensurePageLoaded(
      gallery,
      reader.place,
      () => {
        if (reader.root) step();
      },
      (error) => {
        if (current() !== gallery) return;
        failGallery(
          lightbox,
          gallery.id,
          "[mangaReader] could not load this gallery's page, handing it back:",
          error
        );
      }
    )
  ) {
    showLoading(lightbox);
    return;
  }

  const at = screenNow(gallery);

  // The footer's own name for the page, which Stash cannot work out for itself: its
  // render is of the place it mounted at, and this half is the only thing that knows
  // where the reader is now. See footer.ts. Before the screen's own early return,
  // because a footer left stale is stale whatever the screen is doing.
  const page = reader.place;
  syncFooter(lightbox, page < 0 ? null : imageAt(gallery, page) || null);

  const snapshot = captureSync(lightbox, gallery, settings, at);

  let record = true;
  let drawing = false;
  try {
    if (lastSync && sameSync(snapshot, lastSync)) return;

    // The same position said as a fraction of the book, and the one gesture that
    // crosses it. See progress.tsx. In the third mode the bar is a column too, and it is
    // drawn in the picture area rather than in a row of its own.
    //
    // Whether there is a bar at all is the reader's setting, and a switch can be moved
    // while the lightbox is open — so a bar that is no longer wanted is taken *down*
    // rather than left where it was. That is also what gives the column its width back:
    // the room the fit leaves for the bar is measured from the bar, and a removed element
    // measures nothing. See refitIfReserveChanged, which is what notices.
    if (scrolling) {
      syncProgressBar(lightbox, gallery, at, relaid);
      const builtColumn = ensureColumn(lightbox, gallery);
      if (chromeModesChanged && !builtColumn) refitColumn(columnZoom());
      return;
    }

    removeColumn();
    if (reader.container) {
      applyDirection(reader.container);
      applyFit(reader.container);
      if (reader.awaiting < 0) {
        applySide(reader.container, gallery, reader.shownAt);
      }
    }
    syncProgressBar(lightbox, gallery, at, relaid);

    if (at < 0) return;

    if (
      at === reader.shownAt &&
      reader.container &&
      lightbox.contains(reader.container) &&
      (reader.container.childElementCount || reader.awaiting === at)
    ) {
      return;
    }

    // Only now, with somewhere to draw: inserting the container is what hides the
    // carousel, and a gallery with nothing to show must not be left with a hidden
    // one and an empty screen of ours. A container React removed fails the
    // containment check above and is put back here, even when the screen is unchanged.
    ensureContainer(lightbox);
    if (!reader.container) {
      record = false;
      return;
    }

    const animateQuietly = reader.opening || relaid || silent || quietWindow;
    reader.opening = false;
    drawing = true;
    draw(gallery.screens[at], at, animateQuietly);
  } finally {
    // A draw takes the overlay down when its screen is revealed (see `draw`). Every
    // other exit has nothing left on screen to wait for, so the overlay must not stay
    // over the page — including when a seek back lands on the screen already drawn.
    if (!drawing) hideLoading(lightbox);
    if (record) lastSync = captureSync(lightbox, gallery, settings, at);
  }
}

function columnFraction(): number {
  const gallery = current();
  if (gallery && isWindowed(gallery)) {
    const total = pageTotal(gallery);
    return total > 1 ? Math.max(0, reader.place) / (total - 1) : 0;
  }
  const container = reader.container;
  return container ? columnScrollFraction(container) : 0;
}

function columnPageFraction(page: number): number {
  const gallery = current();
  if (gallery && isWindowed(gallery)) {
    const total = pageTotal(gallery);
    return total > 1 ? page / (total - 1) : 0;
  }
  const container = reader.container;
  return container
    ? columnPageScrollFraction(
        container,
        page - (gallery ? pageBase(gallery) : 0)
      )
    : 0;
}

function scrollColumnFraction(fraction: number): number {
  noteManualInteraction();
  const gallery = current();
  if (gallery && isWindowed(gallery)) {
    const max = Math.max(pageTotal(gallery) - 1, 0);
    const target = Math.min(Math.max(Math.round(fraction * max), 0), max);
    reader.columnSeek = target;
    // A chunk already in the window is free to show while the pointer moves; a
    // distant one would mean a fetch per pointer move, so it waits for the release.
    const paging = gallery.paging;
    if (paging) {
      const chunk = Math.floor(target / paging.chunkSize);
      paging.target = chunk;
      if (paging.loaded.has(chunk) && reader.root) {
        seekTo(reader.root, target);
      }
    }
    return target;
  }
  const container = reader.container;
  return container ? scrollColumnToFraction(container, fraction) : -1;
}

/**
 * Finishes a column-bar drag, applying a deferred windowed jump if one is waiting.
 */
function settleColumn(): void {
  const target = reader.columnSeek;
  reader.columnSeek = null;
  if (target !== null) {
    if (reader.root) seekTo(reader.root, target);
    return;
  }
  onColumnScroll();
}

/**
 * Everything the progress bar draws from, gathered as it is drawn.
 * `chapterNameAt` uses the same chapterAt membership rule as the header, so the
 * bar cannot name a different chapter than the header does.
 *
 * @param gallery - The gallery being read
 * @param at - The screen index currently on show
 * @param lightbox - The lightbox root element
 * @param relaid - Whether the pass just re-cut the gallery's screens
 * @returns The inputs for ensureProgress
 */
export function progressState(
  gallery: MangaReaderGallery,
  at: number,
  lightbox: Element,
  relaid: boolean
): Parameters<typeof ensureProgress>[1] {
  const screen = gallery.screens[at];
  const settings = readSettings();
  const scrolling = settings.readingMode === "scroll";
  return {
    at: Math.max(reader.place, 0),
    total: pageTotal(gallery),
    currentPage: () => Math.max(reader.place, 0),
    readyAt: (page) => pageReady(gallery, page),
    rtl: turnsLeft(settings),
    // The column's bar is a column too, and its extent is the picture area's rather
    // than a measurement of the pages — see progress.tsx.
    //
    // And on the pass that re-cut the pages there is no width to report either, because
    // what is in the picture area is still the *previous* layout's: the old screen's
    // images, or the column's own rows. `pictureWidth` cannot tell one from the other,
    // and the number it gives back is not this screen's width in any sense — a column's
    // page is as wide as the picture area, which is what made the bar flash at very
    // nearly its full length for a moment on the way out of the column. The bar hears
    // "no width" and does what it does for the first screen of a gallery: it stays out of
    // the way until the screen it is about has been measured, and comes out then on the
    // wake it was owed.
    width: scrolling || relaid ? 0 : pictureWidth(screen?.pages.length ?? 0),
    vertical: scrolling,
    column: scrolling
      ? {
          fraction: columnFraction,
          pageFraction: columnPageFraction,
          layoutKey: columnLayoutVersion,
          scrollToFraction: scrollColumnFraction,
          settle: settleColumn,
          deferSettle: isWindowed(gallery),
        }
      : undefined,
    idleMs: settings.progressIdleMs,
    // …and the same fact said to the bar itself, which is where the width it was holding
    // is forgotten. See `lastWidth` in progress.tsx.
    relaid,
    // The ticks, and only the ticks: "chapter marks" is a setting about the bar, so the
    // list the bar draws its marks from is the one that is emptied. What the drag's
    // bubble says comes from `chapterNameAt` below, which reads the chapters whatever
    // this says — a reader who turned the marks off has not asked the bar to stop
    // knowing where the chapters are.
    chapters: settings.showChapterMarks ? gallery.chapters : [],
    chapterNameAt: (page) =>
      chapterNameIn(
        gallery.chapters,
        chapterAt(gallery.chapters, pageAt(gallery, page)?.id || "")
      ),
    locale: getLocale(),
    handlers: {
      onSeek: (to: number) => seekTo(lightbox, to),
    },
  };
}

/** Draws or removes the progress bar for the screen in hand */
function syncProgressBar(
  lightbox: Element,
  gallery: MangaReaderGallery,
  at: number,
  relaid: boolean
): void {
  if (at >= 0 && readSettings().showProgress) {
    ensureProgress(lightbox, progressState(gallery, at, lightbox, relaid));
  } else {
    removeProgress(lightbox);
  }
}

/**
 * Applies the current chrome state and header/footer modes to one lightbox.
 *
 * @param lightbox - The lightbox whose chrome is in hand
 * @param gallery - The gallery being read, or null while it is still loading
 * @param settings - The reader settings to apply; read live when omitted
 * @returns Whether the header/footer modes changed page geometry
 */
export function applyChromeState(
  lightbox: Element,
  gallery: MangaReaderGallery | null = current(),
  settings: MangaReaderSettings = readSettings()
): boolean {
  ensureChrome(lightbox, chromeState(gallery, lightbox));
  lightbox.classList.add(CLASS_TAKEOVER);
  lightbox.classList.toggle(CLASS_ARROWS_HIDDEN, !settings.showArrows);
  if (applyChromeModes(lightbox, settings.headerMode, settings.footerMode)) {
    reader.panBox = null;
    applyView();
    return true;
  }
  return false;
}

/** Handlers already built for a lightbox; they only capture the lightbox itself. */
const handlersByLightbox = new WeakMap<Element, ChromeHandlers>();

/**
 * The handlers the header's controls invoke.
 *
 * @param lightbox - The lightbox the header belongs to
 * @returns The callbacks for the header's controls
 */
function chromeHandlers(lightbox: Element): ChromeHandlers {
  const cached = handlersByLightbox.get(lightbox);
  if (cached) return cached;
  const handlers: ChromeHandlers = {
    onResetZoom: () => {
      noteManualInteraction();
      // Which of the two zooms is in hand is the mode's business, and the button
      // does not care: what a reader pressing it means is "back to the size the
      // pages fit at", in whichever of the two that is.
      if (readSettings().readingMode === "scroll") {
        zoomColumnTo(1);
        return;
      }
      reader.view = fitView();
      applyView();
      sync(lightbox);
    },
    onToggleAutoPlay: toggleAutoPlay,
    onChapter: (to: number) => {
      reader.place = to;
      // A chapter is a page to go to, and in the column that means scrolling to it;
      // in the screen modes the next pass draws the screen it is in.
      if (readSettings().readingMode === "scroll") reader.scrollTo = to;
      noteManualInteraction();
      step();
    },
    onSetting: (next: Partial<MangaReaderSettings>) => {
      saveReaderSettings(next);
      autoPlaySettingsChanged(next);

      // Three of these settings are questions about how the pages are laid out —
      // one page or two, whether the cover stands alone, whether a wide page is a
      // spread — and every one of them has to re-lay the pages, or the reader
      // flips one and watches nothing happen until they reopen the lightbox. The
      // arrival animation is the one that is not: changing it must not re-lay the
      // pages, which would redraw the screen they are looking at for a setting
      // that cannot change it.
      // Nothing is re-laid here: the pass that follows compares what the settings
      // say against what this gallery was cut by — `pairedWith` — and lays it out
      // again when they differ. One place that decides a layout rather than two,
      // which is how the stale cache and the freshly-pushed setting stayed in step.
      //
      // The pass runs whatever changed, including a setting that moves no page at
      // all: a switch carries its own state and would look right either way, but a
      // pair of buttons does not — the half that was pressed has to *become* the
      // chosen one, and a mark that only moves on the next pass is a press that
      // looks like it did nothing.
      redrawChrome();
    },
    onClose: () => pressEscape(),
  };
  handlersByLightbox.set(lightbox, handlers);
  return handlers;
}

/**
 * Everything the header draws from, gathered at the moment it is drawn.
 *
 * The chapter the reader is in comes from the chapter's own list of images — an image
 * in no chapter is in none, and the header says so rather than naming the chapter
 * before it. That is the answer Stash's own header could not give, and one of the
 * reasons this one is the plugin's.
 *
 * @param gallery - The gallery being read, or null while it is still loading
 * @param lightbox - The lightbox root element
 * @returns The inputs for ensureChrome
 */
export function chromeState(
  gallery: MangaReaderGallery | null,
  lightbox: Element
): ChromeState {
  const common = {
    settings: readSettings(),
    locale: getLocale(),
    autoPlay: isAutoPlaying(),
    handlers: chromeHandlers(lightbox),
  };
  if (!gallery) return { ...common, loading: true };
  const place = Math.max(reader.place, 0);
  const pageId = pageAt(gallery, place)?.id || "";

  return {
    ...common,
    loading: false,
    number: place + 1,
    total: pageTotal(gallery),
    chapter: chapterAt(gallery.chapters, pageId),
    placed: gallery.chapters,
    zoomed: zoomedNow(),
  };
}

/** Capture listeners the reader keeps on its lightbox root. */
function lightboxInputListeners(): ReadonlyArray<
  [type: string, handler: (event: Event) => void]
> {
  return [
    ["click", onNavClick],
    ["wheel", onSpreadWheel],
  ];
}

function detachLightboxInput(root: Element | null): void {
  if (!root) return;
  for (const [type, handler] of lightboxInputListeners()) {
    root.removeEventListener(type, handler, true);
  }
}

/**
 * Starts listening for clicks on Stash's nav buttons and for wheel gestures over the
 * lightbox, once per lightbox.
 *
 * In the capture phase on the lightbox itself, which is what puts this in front of
 * Stash's own React handler: React listens on the root container, and an event that
 * has already been stopped on the way down never reaches it. The wheel listener is
 * on the lightbox rather than the picture area, so a modifier + wheel over the
 * chrome keeps the reader's binding rather than the browser's zoom or nothing.
 *
 * @param lightbox - The lightbox to attach the input listeners to
 */
export function watchLightboxInput(lightbox: Element): void {
  if (reader.inputRoot === lightbox) return;

  detachLightboxInput(reader.inputRoot);
  for (const [type, handler] of lightboxInputListeners()) {
    lightbox.addEventListener(type, handler, true);
  }
  reader.inputRoot = lightbox;
}

/**
 * Creates the container, or puts it back if React has taken it away.
 *
 * Called only when there is something to draw, which is what makes a gallery with
 * nothing to show harmless: no container, and the carousel never hidden.
 *
 * @param lightbox - The lightbox to create the container in
 */
export function ensureContainer(lightbox: Element): void {
  const display = lightbox.querySelector(SELECTOR_DISPLAY);

  if (!display) {
    deactivate();
    return;
  }

  watchLightboxInput(lightbox);
  // Pointer input lives on the untransformed picture area, not the container below:
  // panning and zooming transform the container and move its hit area with it, so
  // listeners there would miss events landing on the uncovered display.
  display.addEventListener("click", onSpreadClick);
  display.addEventListener("mousedown", onSpreadPress);
  display.addEventListener("pointerdown", onTouchDown);

  if (reader.container && reader.container.parentNode === display) return;

  if (reader.container) {
    reader.reinserts += 1;
    if (reader.reinserts > MAX_REINSERTS) {
      console.error(
        "[mangaReader] the lightbox keeps removing the reader's container — " +
          "turning the spread view off rather than fighting it"
      );
      reader.abandoned = true;
      deactivate();
      return;
    }
  }

  if (!reader.container) {
    reader.container = document.createElement("div");
    reader.container.className = CLASS_SPREAD;
    applyDirection(reader.container);
    // The third mode's own way of moving the reader. Harmless in the other two: a
    // screen is not a scroll box and fires nothing.
    reader.container.addEventListener("scroll", onColumnScroll);
    // An image that has not arrived measures nothing, and the progress bar is as wide
    // as the pages: this is the one event that says they are here, since a picture
    // finishing is not a change to the document for the observer to see.
    reader.container.addEventListener(
      "load",
      () => {
        if (!reader.root) return;
        lastSync = null;
        sync(reader.root);
      },
      true
    );
  }

  // Stash's own layers above this one are positioned; this makes the display the
  // containing block for the container rather than the page.
  (display as HTMLElement).style.position = "relative";
  applyFit(reader.container);
  display.appendChild(reader.container);
  mountStage(reader.container);
  lightbox.classList.add(CLASS_ACTIVE);
}

/** Finds the old top page in a rebuilt column and its offset inside that row */
function columnRestore(
  oldPages: MangaReaderGallery["pages"],
  newPages: MangaReaderGallery["pages"],
  container: HTMLElement
): { page: number; within: number } | null {
  const top = container.scrollTop || 0;
  const oldAt = columnPageAt(container);
  if (oldAt < 0) return null;
  const oldPage = oldPages[oldAt];
  const oldOffset = rowOffset(container, oldAt) ?? top;
  const newAt = oldPage ? newPages.indexOf(oldPage) : -1;
  return newAt >= 0
    ? { page: newAt, within: Math.max(0, top - oldOffset) }
    : null;
}

/**
 * The column of pages: built once per gallery, and then scrolled rather than drawn.
 *
 * `ensureContainer` first, because this is the same container the other two modes
 * draw a screen into — the one that covers Stash's carousel. What changes is what is
 * inside it and how it behaves: a row per page, in reading order, scrolled by the
 * browser rather than turned a screen at a time.
 *
 * The transform goes: the zoom here is a transform on this container and a scroll box
 * cannot be transformed (`clientX` stops meaning what it meant, and the scrolled
 * content moves with it). What zooms instead is the pages' own width — see setColumnZoom
 * in scroll.ts, where the fit and its cap live.
 *
 * @param lightbox - The lightbox the column belongs to
 * @param gallery - The gallery whose pages the column shows
 * @returns Whether the column was built and fitted afresh on this pass
 */
export function ensureColumn(
  lightbox: Element,
  gallery: MangaReaderGallery
): boolean {
  ensureContainer(lightbox);
  if (!reader.container) return false;
  applyFit(reader.container);
  reader.opening = false;
  cancelPendingScreen();

  reader.container.classList.remove(CLASS_SIDE_LEFT, CLASS_SIDE_RIGHT);
  reader.container.classList.add(CLASS_SCROLL);
  // And the mode on the lightbox, for the one rule that is about Stash's own furniture
  // rather than this plugin's: the chevron that sits where this bar now is. See the
  // stylesheet.
  lightbox.classList.add(CLASS_SCROLLING);
  reader.container.style.transform = "";
  reader.view = fitView();

  let built = false;
  let restore: { page: number; within: number } | null = null;
  const sameColumn =
    reader.columnFor === gallery.id && reader.columnIn === reader.container;
  // **The pages, not only the gallery.** A revalidated gallery is rebuilt from a
  // fresh answer: same id and same container, a different list — and the column's
  // window and its offsets are that list's, so it is built again. A pass over a
  // cached gallery hands the same array back and changes nothing.
  if (
    reader.columnFor !== gallery.id ||
    reader.columnIn !== reader.container ||
    reader.columnPagesOf !== gallery.pages
  ) {
    const previousZoom = sameColumn ? columnZoom() : 1;
    if (sameColumn && reader.columnPagesOf && reader.scrollTo === null) {
      restore = columnRestore(
        reader.columnPagesOf,
        gallery.pages,
        reader.container
      );
    }
    buildColumn(reader.container, gallery.pages, (page) => pageUrl(page));
    reader.columnFor = gallery.id;
    reader.columnIn = reader.container;
    reader.columnPagesOf = gallery.pages;
    built = true;
    // Nothing to wait for: every row's height comes from the page's own shape, so the
    // column is complete the moment it is built.
    // A fresh column at the size the pages fit at, like a fresh screen: the zoom is
    // this reader's for as long as they are reading, and coming back to the mode is
    // not asking for the last one. Here rather than above, because this runs on every
    // pass — and a reset on every pass is a zoom that never happens.
    refitColumn(previousZoom);
    if (restore) {
      scrollColumnTo(reader.container, restore.page, restore.within);
      refreshScrollProgress();
      return true;
    }
  } else {
    // The column is already built and already fitted — but fitted *with* something, and
    // the bar may have arrived since: it is drawn in this pass, by ensureProgress, and a
    // pass that could not draw it left the fit at the full width. See
    // refitIfReserveChanged, which is also where the same comparison serves a window that
    // changed size between two passes.
    refitIfReserveChanged();
  }

  // Where the reader is, in the column's own coordinates. On a fresh column that is
  // the page they were on — the mode was switched, and the place did not move — and
  // otherwise only when something asked. scrollColumnTo draws the window around the
  // page first: a scroll to an offset no drawn row covers would be clamped by whatever
  // the padding boxes happen to say.
  const to = built ? reader.place : reader.scrollTo;
  reader.scrollTo = null;
  if (to !== null && to >= 0) {
    scrollColumnTo(reader.container, to - pageBase(gallery));
    refreshScrollProgress();
  }
  return built;
}

/**
 * Takes the column away, for a mode that draws screens.
 *
 * Only when there is one: this is called on every pass of the other two modes, and
 * doing its work then — clearing the class, and the transform with it — would be this
 * function undoing the zoom on every pass of a lightbox that never had a column in it.
 */
export function removeColumn(): void {
  reader.scrollTo = null;
  reader.columnSeek = null;
  reader.fittedWith = null;
  if (reader.columnFor === null) return;

  reader.columnFor = null;
  reader.columnIn = null;
  reader.columnPagesOf = null;
  forgetColumn();
  reader.view = fitView();
  // And the screen is drawn again: while the column was up, nothing was drawn into
  // this container and `shownAt` still says the screen from before it — which the pass
  // would take for the screen already on show, leaving the reader the column's own rows
  // in a mode that has no column.
  reader.shownAt = -1;
  reader.container?.classList.remove(
    CLASS_SCROLL,
    CLASS_SIDE_LEFT,
    CLASS_SIDE_RIGHT
  );
  reader.root?.classList.remove(CLASS_SCROLLING);
}

/**
 * The reader scrolled the column, so the page at the top is where they are now.
 *
 * This is not the same thing as the pass that follows it. That pass draws whatever
 * the mode says, and in this mode what it draws depends on `place` — so if this asked
 * for a scroll as well, the reader's own scrolling would be undone by the answer to
 * it. It does not: only a turn, a chapter, the bar, or the mode being entered puts a
 * request in `scrollTo`, and this is none of those.
 *
 * The window the column draws is slid here as well — a scroll that has nearly left it
 * would otherwise run off the drawn rows. That is drawing, not moving: the padding
 * boxes keep every offset where it was.
 */
export function onColumnScroll(): void {
  const lightbox = reader.root;
  if (!lightbox || !reader.container) return;
  if (readSettings().readingMode !== "scroll" || !wanted()) return;
  const gallery = current();
  if (!gallery) return;

  const at = columnPageAt(reader.container);
  if (at < 0) return;

  columnScrolled(reader.container);

  const place = pageBase(gallery) + at;
  if (place === reader.place) {
    refreshScrollProgress();
    return;
  }
  if (progressScrubbing()) return;

  reader.place = place;
  sync(lightbox);
}

/**
 * How long a screen may be held back waiting for its images.
 *
 * Waiting is the point — two pages that arrive separately read as a flicker rather
 * than as a page — but waiting *forever* on one slow image is worse than either.
 * Past this, whatever has arrived is shown and the rest lands when it lands.
 */
export const REVEAL_BUDGET_MS = 300;

/**
 * A chapter list was written — by the tab's form, or by an import.
 *
 * The cached gallery is drawn from the list it was read with, so it is drawn from a
 * list that is now out of date: the chapter menu and the progress bar's ticks would
 * go on showing the chapters as they were. What was written comes with the news, so
 * there is nothing to fetch — the same chapters placed in the order this half is
 * already using, and the lightbox's own furniture is right again. The reader is not
 * moved: a rename or a boundary is not a reason to turn a page.
 */
watchChapters((changedGalleryId, chapters) => {
  const gallery = reader.loaded.get(changedGalleryId);
  if (!gallery) return;

  gallery.chapters = placeForGallery(
    gallery.canonical,
    gallery.pages,
    chapters
  );
  if (reader.root) sync(reader.root);
});

type ScreenAnimation = Exclude<MangaReaderAnimation, "none">;

interface TrackedAnimation {
  cancel(): void;
  finished: Promise<unknown>;
}

let runningAnimations: TrackedAnimation[] = [];
let outgoingScreen: HTMLElement | null = null;

/** Runs `done` when the animation finishes, whether it ends or is cancelled */
function whenAnimationDone(
  animation: TrackedAnimation,
  done: () => void
): void {
  animation.finished.then(done, done);
}

/** Drops a finished animation from the ones a later draw must cancel */
function forgetAnimation(animation: TrackedAnimation): void {
  runningAnimations = runningAnimations.filter((item) => item !== animation);
}

/** Tracks an animation so a later draw can cancel it, then runs `done` if given */
function trackArrival(animation: TrackedAnimation, done?: () => void): void {
  runningAnimations.push(animation);
  whenAnimationDone(animation, () => {
    forgetAnimation(animation);
    done?.();
  });
}

/** Takes away the outgoing snapshot layer */
function dropOutgoing(element: HTMLElement | null = outgoingScreen): void {
  if (!element) return;
  if (outgoingScreen === element) outgoingScreen = null;
  element.remove();
}

/** Cancels the previous arrival animation and takes away its outgoing layer */
function clearScreenAnimation(): void {
  for (const animation of runningAnimations) animation.cancel();
  runningAnimations = [];
  dropOutgoing();
}

/** The arrival animation to play, or null when none or reduced motion skips it */
function screenAnimation(
  settings: Pick<MangaReaderSettings, "animation"> = readSettings()
): ScreenAnimation | null {
  const animation = settings.animation;
  if (!animation || animation === "none") return null;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    return null;
  return animation;
}

/** The screen currently drawn in a container, if there is one */
function screenIn(element: HTMLElement): HTMLElement | null {
  const first = element.firstElementChild;
  if (!(first instanceof HTMLElement)) return null;
  return first.classList.contains(CLASS_SCREEN) ? first : null;
}

/** Copies the current screen before the stage replaces it, for the slide's exit half */
function snapshotScreen(element: HTMLElement): HTMLElement | null {
  if (!element.parentElement || !screenIn(element)) return null;
  const clone = element.cloneNode(true) as HTMLElement;
  clone.classList.add("manga-reader-outgoing");
  clone.setAttribute("aria-hidden", "true");
  clone.style.pointerEvents = "none";
  element.parentElement.insertBefore(clone, element.nextSibling);
  outgoingScreen = clone;
  return clone;
}

/** Measures the current screen's page boxes in container layout space */
function captureFlipPages(element: HTMLElement): FlipPages | null {
  const pages = Array.from(
    element.querySelectorAll<HTMLElement>("." + CLASS_PAGE)
  );
  if (!pages.length || pages.length > 2) return null;
  const cRect = element.getBoundingClientRect();
  const layoutW = element.offsetWidth;
  const scale = layoutW > 0 && cRect.width > 0 ? cRect.width / layoutW : 1;
  const measured = pages.map((page) => {
    const r = page.getBoundingClientRect();
    return {
      page,
      box: {
        x: (r.left - cRect.left) / scale,
        y: (r.top - cRect.top) / scale,
        w: r.width / scale,
        h: r.height / scale,
      },
    };
  });
  measured.sort((a, b) => a.box.x - b.box.x);
  return {
    boxes: measured.map((item) => item.box),
    pages: measured.map((item) => item.page),
  };
}

/** Starts the page-curl transition between the old and new screens */
function startFlip(
  container: HTMLElement,
  previous: FlipPages | null,
  forward: boolean
): PageCurlHandle | null {
  const host = container.parentElement;
  const overlayHost = reader.root;
  if (!previous || !host || !(overlayHost instanceof HTMLElement)) {
    return null;
  }
  const next = captureFlipPages(container);
  if (!next) return null;
  const style = window.getComputedStyle(container);
  const rect = container.getBoundingClientRect();
  const width = container.offsetWidth || Math.round(rect.width);
  const height = container.offsetHeight || Math.round(rect.height);
  if (width <= 0 || height <= 0) return null;
  return playPageCurl({
    host,
    // The display clips zoomed pages at the header; the curl's top lift and its
    // shadow keep their headroom on the lightbox above it.
    overlayHost,
    resolveImage: preloadedImage,
    container,
    width,
    height,
    baseTransform: style.transform === "none" ? "" : style.transform,
    transformOrigin: style.transformOrigin,
    reading: container.classList.contains(CLASS_LTR) ? "ltr" : "rtl",
    forward,
    previous,
    next,
    duration: animationDuration(readSettings(), "flip"),
  });
}

/**
 * Animates a screen as it arrives.
 *
 * The fade is against the lightbox's own background, not over the page before it. A
 * cross-fade is smoother on a photograph and worse on everything else: two pages of
 * text superimposed are illegible soup for as long as it lasts, which is the opposite
 * of what a fade is for. The slide moves the incoming screen layer in from the
 * reading side while the cloned outgoing screen leaves by the other edge; the
 * container itself stays put, so pointer events keep their target.
 *
 * The carousel is hidden rather than gone, so what shows through is Stash's own
 * backdrop. Whether it happens, which way, and how long it takes are the reader's
 * settings in the options panel. Skipped entirely for a reader who has asked their
 * system for less motion: this is decoration, and decoration does not get to
 * overrule that.
 *
 * @param element - The incoming screen element to animate
 * @param forward - Whether the turn goes forward in reading order
 * @param animation - The arrival animation to play
 * @param outgoing - The cloned outgoing screen for the slide's exit half, if any
 * @returns The incoming screen's animation
 */
export function animateScreen(
  element: HTMLElement,
  forward: boolean,
  animation: ScreenAnimation,
  outgoing: HTMLElement | null
): Animation {
  const settings = readSettings();
  let arrival: Animation;
  if (animation === "fade") {
    arrival = element.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: animationDuration(settings, "fade"),
      easing: "ease-out",
    });
  } else {
    const duration = animationDuration(settings, "slide");
    const reading = turnsLeft(settings) ? -1 : 1;
    const from = forward ? reading : -reading;
    const offset = from > 0 ? "100%" : "-100%";
    arrival = element.animate(
      [{ transform: `translateX(${offset})` }, { transform: "translateX(0)" }],
      { duration, easing: "ease-out" }
    );
    if (outgoing) {
      const outBase = outgoing.style.transform;
      const leave = from > 0 ? "-100%" : "100%";
      const exit = outgoing.animate(
        [
          { transform: outBase || "translateX(0)" },
          {
            transform: `${outBase ? `${outBase} ` : ""}translateX(${leave})`,
          },
        ],
        { duration, easing: "ease-out" }
      );
      trackArrival(exit, () => dropOutgoing(outgoing));
    }
  }
  return arrival;
}

let revealTimer: number | null = null;

function clearRevealTimer(): void {
  if (revealTimer !== null) window.clearTimeout(revealTimer);
  revealTimer = null;
}

function cancelPendingScreen(): void {
  reader.drawGeneration += 1;
  clearRevealTimer();
  reader.awaiting = -1;
  reader.animating = false;
  clearScreenAnimation();
}

/**
 * Draws one screen, and warms the pages either side of it.
 *
 * The screen's images are warmed **detached** and the screen is handed to React in
 * one step: the two images of a pair are fetched in parallel and finish at different
 * times, and a screen that appears in two pieces is the flicker this avoids. Until
 * both are ready — or the budget runs out — whatever the reader is already looking
 * at stays where it is, which for a page turn means the page they just left. (On the
 * first screen there is nothing to keep, so there the wait is a blank.)
 *
 * A `silent` screen arrives without an animation: changing the reading mode or
 * pairing re-cuts the layout, and a gallery refresh is not a page turn.
 *
 * @param screen - The screen to draw
 * @param at - The screen's index in the gallery
 * @param silent - Whether to draw without an arrival animation
 */
export function draw(
  screen: MangaReaderScreen,
  at: number,
  silent: boolean
): void {
  if (!reader.container) return;
  holdAutoPlay();

  // Which edge the arriving screen comes from for the slide animation. A relaid or
  // first screen has no previous index, so it counts as moving forward.
  const forward = at >= reader.shownAt;

  // A fresh draw supersedes any wait in flight: whatever was being waited for is
  // not what is being drawn now. See `awaiting` for what the wait is for.
  cancelPendingScreen();

  // In reading order: the earlier page first in the DOM. The stylesheet leaves it
  // in that order for `.is-ltr` and reverses the pair for right-to-left reading,
  // so the order here stays "as read".
  const pages = screen.pages.map((page, index) => ({
    url: pageUrl(page),
    alt: String(screen.start + index + 1),
    width: page.width,
    height: page.height,
  }));
  const probes = pages.map((page) => {
    const warmed = preloadedImage(page.url);
    if (warmed) return warmed;
    const image = new Image();
    image.src = page.url;
    return image;
  });

  const mine = reader.drawGeneration;
  let revealed = false;
  const reveal = (): void => {
    // Superseded by a later turn, or the mode went off while waiting.
    if (revealed || mine !== reader.drawGeneration || !reader.container) return;
    revealed = true;
    clearRevealTimer();

    // The wait is over, and the screen is a screen the container's children can
    // answer for again — which is what tells a container React has taken away from
    // one that is merely empty because nothing was drawn yet.
    if (reader.awaiting === at) reader.awaiting = -1;

    const animation = silent ? null : screenAnimation();
    const outgoing =
      animation === "slide" ? snapshotScreen(reader.container) : null;

    // Where the reader is looking, one screen on: the middle of it, at whatever
    // zoom they were reading at. Stash does the same on its own image change, and
    // resetting it here — with the screen rather than with the turn — covers the
    // other ways a screen arrives: a chapter, a pairing change, a re-lay.
    reader.view = centred(reader.view);
    applyView();
    const previous =
      animation === "flip" ? captureFlipPages(reader.container) : null;

    reader.container.classList.toggle(CLASS_SINGLE, screen.pages.length === 1);
    applySide(reader.container, current(), at);
    renderStage(reader.container, { kind: "screen", pages });
    hideLoading(reader.root);
    let arrival: TrackedAnimation | null = null;
    if (animation) {
      const incoming = reader.container.querySelector(
        "." + CLASS_SCREEN
      ) as HTMLElement | null;
      if (incoming) {
        if (animation === "flip") {
          const handle = startFlip(reader.container, previous, forward);
          arrival = handle ?? animateScreen(incoming, forward, "fade", null);
        } else {
          arrival = animateScreen(incoming, forward, animation, outgoing);
        }
      } else {
        dropOutgoing(outgoing);
      }
    }

    // A quiet screen is a re-laid or opening one, and it can reuse an image from
    // the screen before it (double pages to single), so no load event fires to
    // measure it. Measure the bar now instead of leaving it at the zero width the
    // re-layout pass wrote.
    if (silent) {
      const lightbox = reader.root;
      const gallery = current();
      if (lightbox && gallery) syncProgressBar(lightbox, gallery, at, false);
    }

    // The neighbours are warmed *after* this screen is up rather than alongside it:
    // they are four more images, and on a cold screen they would be competing for
    // the same bandwidth as the pair the reader is waiting for.
    preload(at);
    if (!arrival) {
      autoPlayScreenReady();
    } else {
      reader.animating = true;
      const settled = (): void => {
        if (mine !== reader.drawGeneration) return;
        reader.animating = false;
        autoPlayScreenReady();
      };
      trackArrival(arrival, settled);
    }
  };

  // Already in the browser's cache — or a DOM that cannot say — means there is
  // nothing to wait for, and the screen goes up in the same tick as the turn.
  if (probes.every((image) => image.complete !== false)) {
    reveal();
  } else {
    reader.awaiting = at;
    Promise.all(probes.map(decodedImage)).then(reveal);
    revealTimer = window.setTimeout(() => {
      revealTimer = null;
      reveal();
    }, REVEAL_BUDGET_MS);
  }

  reader.shownAt = at;

  const gallery = current();
  if (!reader.logged && gallery) {
    reader.logged = true;
    // One line per read, on the first gallery of the session: what was paired, as
    // the key the layout was cut by. The first thing to look at when the pairs look
    // wrong.
    console.info(
      "[mangaReader] " +
        gallery.screens.length +
        " screen(s) from " +
        pageTotal(gallery) +
        " page(s), pairing " +
        pairingKey()
    );
  }
}

interface PreloadedImage {
  image: HTMLImageElement;
  decoded: boolean;
}

const preloaded = new Map<string, PreloadedImage>();

/** A decoded image from preload, if it is still in play and usable */
function preloadedImage(url: string): HTMLImageElement | null {
  const entry = preloaded.get(url);
  return entry?.decoded ? entry.image : null;
}

/**
 * Warms and decodes the images of the screens either side, and keeps the
 * current screen's decoded images for the outgoing half of the next flip.
 *
 * A page turn that waits for its own bytes or decode feels broken, and a screen
 * is two images rather than one. Entries still in play are reused rather than
 * decoded again, and with the version stamp on the URL (see pageUrl) what
 * preload fills is the same entry Stash's own lightbox reads, so the next turn
 * is a cache hit rather than a fetch.
 *
 * @param at - The screen index currently on show
 */
export function preload(at: number): void {
  const gallery = current();
  if (!gallery) return;

  const wanted = new Set<string>();
  for (const delta of [-1, 0, 1]) {
    const screen = gallery.screens[at + delta];
    if (!screen) continue;
    for (const page of screen.pages) wanted.add(pageUrl(page));
  }
  for (const url of preloaded.keys()) {
    if (!wanted.has(url)) preloaded.delete(url);
  }

  for (const delta of [1, -1]) {
    const screen = gallery.screens[at + delta];
    if (!screen) continue;

    for (const page of screen.pages) {
      const url = pageUrl(page);
      if (preloaded.has(url)) continue;
      const entry: PreloadedImage = { image: new Image(), decoded: false };
      entry.image.src = url;
      preloaded.set(url, entry);
      void decodedImage(entry.image).then(() => {
        entry.decoded =
          entry.image.complete !== false &&
          entry.image.naturalWidth > 0 &&
          entry.image.naturalHeight > 0;
      });
    }
  }
}

/**
 * Where the reader is on screen, as a screen index, or -1 when it is nowhere yet.
 *
 * A screen is what the reader draws; `place` is a page. This is the one conversion
 * between them, and the only thing a turn has to know.
 *
 * @param gallery - The gallery whose screens are searched
 * @returns The screen index, or -1 when there is none yet
 */
export function screenNow(gallery: MangaReaderGallery): number {
  if (reader.place < 0) return -1;
  return screenAt(gallery.screens, reader.place);
}

/**
 * Stops drawing and undoes everything drawing changed.
 *
 * Leaves the lightbox as found: carousel visible, display positioning restored,
 * container gone. Nothing here assumes a good state: the takeover can be
 * switched off in settings at any moment, and the lightbox may already be closing.
 */
export function deactivate(): void {
  stopAutoPlay();
  reader.counting.clear();
  lastSync = null;
  resetListPageSync();
  cancelGestures();
  cancelPendingScreen();
  releasePageCurlResources();
  preloaded.clear();
  removeColumn();

  detachLightboxInput(reader.inputRoot);
  reader.inputRoot = null;

  if (reader.container) {
    unmountStage();
    reader.container.remove();
    reader.container = null;
  }

  // A new container is a new view — see ensureContainer, which is where it is made.
  // This much is for the container that had one: the lightbox is gone and nothing
  // should be waiting on its release.
  reader.view = fitView();
  reader.panBox = null;

  // The header goes with the drawing, and the lightbox gets Stash's own back: the
  // class that hides its chrome is the one that carries this plugin's.
  if (reader.root) {
    removeChromeModes(reader.root);
    removeChrome(reader.root);
    removeProgress(reader.root);
    hideLoading(reader.root);
  }
  const gallery = current();
  const page = gallery ? pageAt(gallery, reader.place) : undefined;
  if (gallery && page) {
    reader.lastPage = { galleryId: gallery.id, pageId: page.id };
  }
  reader.place = -1;

  if (reader.root) {
    unclaim(reader.root);
    const display = reader.root.querySelector(
      SELECTOR_DISPLAY
    ) as HTMLElement | null;
    if (display) display.style.position = "";
  }

  reader.shownAt = -1;
}

/** Clears reader state left by a closed lightbox. */
export function closeLightbox(): void {
  reader.abandoned = false;
  reader.handedFor = null;
  reader.startPlace = -1;
  reader.opening = false;
  for (const key of [...reader.loaded.keys()]) {
    if (isImageSourceId(key)) reader.loaded.delete(key);
  }
  // Any read in flight belongs to the element being closed; a reopen starts its
  // own. The answer still checks the element, so this is a tidy-up, not the guard.
  reader.pending = null;
  reader.failedGallery = null;
  reader.counting.clear();

  deactivate();
  reader.root = null;
  reader.galleryId = null;
  reader.imageSourceSnapshot = null;
  reader.logged = false;
}

/**
 * The column's fit, applied — with the room the progress bar stands on left free.
 *
 * Every path that re-fits the column comes through here rather than calling
 * `setColumnZoom` directly, because the fit depends on the bar: it is drawn down the
 * side of the picture area, and a page fitted to the area's full width has its
 * right-hand edge under it. The reserve is measured rather than written down, so the
 * stylesheet's own numbers stay in the stylesheet.
 *
 * @param next - The column zoom factor to fit at
 */
export function refitColumn(next: number): void {
  const container = reader.container;
  if (!container) return;

  // The pages stay centred: the fit takes the bar's room off *both* sides of the width,
  // so the middle of a page stays the middle of the picture area and the bar gets the
  // same space on either hand. Nothing is padded or shifted — a page moved across to
  // make room is a page the reader has to find again.
  const areaWidth = container.getBoundingClientRect().width;
  const reserve = barReserve();
  reader.fittedWith = reserve;
  setColumnZoom(next, reserve);
  const widest = columnWidth();
  setColumnWidth(container, widest);
  placeVerticalBar(areaWidth, widest, reserve);
}

/**
 * Re-fits the column if the room the bar stands on is not the room it was fitted with.
 *
 * The reserve is a measurement of the bar, and the bar is drawn by a *different* function
 * in the same pass (ensureProgress, a few lines above ensureColumn in sync). So the first
 * pass of a lightbox can fit the column before the bar is there to be measured — a pass
 * that found no footer to put it in, or a gallery whose pages are still being read — and
 * a column fitted at the full width is a page with its edge under the bar, which is the
 * one thing the reserve exists to prevent. A resize re-fits it and a zoom re-fits it, but
 * a bar *arriving* is neither, so the comparison is made here instead: the answer is the
 * same number every pass once the bar is up, and a fit that changes nothing writes
 * nothing.
 */
export function refitIfReserveChanged(): void {
  if (!reader.container) return;
  if (barReserve() !== reader.fittedWith || columnFitChanged()) {
    refitColumn(columnZoom());
  }
}

/**
 * Asks for a pass, for the changes that are nobody's DOM mutation.
 *
 * The pages are measured from their layout boxes, so anything that changes what they
 * are fitted to changes what the progress bar measures — and a resize or a
 * fullscreen change is not a change to the document for the observer to see.
 */
export function measureAgain(): void {
  if (!wanted() || measureScheduled) return;
  measureScheduled = true;
  const run = (): void => {
    measureScheduled = false;
    // The column's fit is a measurement of the box rather than a share of it — a page is
    // only ever as wide as one screenful is tall — so a window that changed size has
    // changed it, and the rows are in pixels and would keep the old size without this.
    // The other two modes measure themselves as they draw; this one has nothing to draw.
    if (readSettings().readingMode === "scroll") refitColumn(columnZoom());
    reader.panBox = null;
    if (!reader.root) return;
    lastSync = null;
    sync(reader.root);
  };
  if (typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(run);
  } else {
    window.setTimeout(run, 0);
  }
}

/**
 * The untransformed size of the screen's page boxes, or the picture area when the
 * boxes have not been laid out.
 *
 * Fit width and Original can make a screen taller or wider than the picture area, so
 * the pan needs the content's size rather than the box's. Layout offsets are used
 * because they ignore the container transform; a DOM without layout answers zero and
 * falls back to the picture area.
 */
function screenContentSize(): { width: number; height: number } {
  const container = reader.container;
  if (!container) return { width: 0, height: 0 };
  const span = pageSpan(container, true);
  if (!span.complete || !(span.width > 0) || !(span.height > 0)) {
    return {
      width: container.clientWidth,
      height: container.clientHeight,
    };
  }
  return { width: span.width, height: span.height };
}

/**
 * Whether a touch drag should pan the pages rather than turn them.
 *
 * A zoom always pans, as before. A fit width or Original screen can overflow the
 * picture area at zoom 1, and a zoomed column scrolls sideways with a drag.
 *
 * @returns True when there is something to pan
 */
export function canPan(): boolean {
  const settings = readSettings();
  if (settings.readingMode === "scroll") return columnOverflows();
  if (isZoomed(reader.view)) return true;
  if (readerFitMode(settings) === "screen") return false;
  const container = reader.container;
  if (!container) return false;
  const content = screenContentSize();
  return (
    content.width > container.clientWidth + 1 ||
    content.height > container.clientHeight + 1
  );
}

/**
 * Puts the view on the pages.
 *
 * The whole screen is scaled as one thing, because that is the unit this half reads
 * in: a pair of pages zooms together, and the transform that does it is one line
 * rather than one per image. `translate` first so the movement is in pixels of the
 * screen rather than of the scaled pages.
 *
 * A transform does not clip, so the pages scaled past the edge of the picture area
 * would paint over the header — which is exactly what Stash's own slides prevent,
 * and what the `overflow` rule in reader.css prevents here.
 */
export function applyView(): void {
  if (!reader.container) return;

  const settings = readSettings();
  // In the column there is no transform — the zoom is the pages' own width, and a
  // transform on a scroll box would leave its scroll range behind (see scroll.ts). The
  // class is toggled all the same, because what it says is that there is something here
  // to drag, which is true of a zoomed column: the drag scrolls it.
  if (settings.readingMode !== "scroll") {
    if (isZoomed(reader.view) || reader.view.x !== 0 || reader.view.y !== 0) {
      let box = reader.panBox;
      if (!box || box.width <= 0 || box.height <= 0) {
        box = {
          width: reader.container.clientWidth,
          height: reader.container.clientHeight,
        };
        reader.panBox = box;
      }
      const content =
        readerFitMode(settings) !== "screen"
          ? screenContentSize()
          : { width: box.width, height: box.height };
      reader.view = clampPan(
        reader.view,
        box.width,
        box.height,
        content.width,
        content.height
      );
    }
    reader.container.style.transform = `translate(${reader.view.x}px, ${reader.view.y}px) scale(${reader.view.zoom})`;
  }
  reader.container.classList.toggle(CLASS_ZOOMED, zoomedNow());
}

/**
 * Whether the pages are drawn larger than the size they fit at, in either mode
 *
 * @returns True when the pages are zoomed past their fit
 */
export function zoomedNow(): boolean {
  if (readSettings().readingMode === "scroll") return columnZoom() !== 1;
  return isZoomed(reader.view);
}

/**
 * Draws the header again, because a zoom or auto-play is a thing the header says
 * something about.
 *
 * Through `sync` rather than at the header directly: it is the one path that decides
 * what is drawn, it is cheap when nothing has changed, and a second way in would be a
 * second set of conditions to keep in step with the first. While there is no gallery
 * in hand, sync does not reach the chrome, so the header state is applied directly
 * instead; while Stash is replacing the lightbox with its loading state, both are
 * left alone until the next pass finds it back.
 */
export function redrawChrome(): void {
  const lightbox = reader.root;
  if (!lightbox) return;
  if (current() && !lightboxIsLoading(lightbox)) {
    sync(lightbox);
    return;
  }
  if (!current()) applyChromeState(lightbox, null);
}
