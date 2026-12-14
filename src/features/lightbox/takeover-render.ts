import { placeChapters, chapterAt } from "@/features/chapters/chapters";
import { watchChapters } from "@/features/chapters/chapters-edit";
import { ensureChrome, forgetOpenMenu, removeChrome } from "./chrome/chrome";
import { syncFooter } from "./chrome/footer";
import { barReserve, ensureProgress, removeProgress } from "./chrome/progress";
import {
  CLASS_ACTIVE,
  CLASS_PAGE,
  CLASS_SINGLE,
  CLASS_SPREAD,
  CLASS_TAKEOVER,
  CLASS_ZOOMED,
  MAX_REINSERTS,
} from "./takeover";
import {
  current,
  laidOut,
  pairingKey,
  placeOf,
  step,
  wanted,
} from "./takeover-gallery";
import { reader } from "./takeover-state";
import type { MangaReaderGallery, MangaReaderSettings } from "./types";
import type { MangaReaderScreen } from "./layout/spreads";
import { pageUrl, screenAt } from "./layout/spreads";
import { FADE_MS, writeSettings } from "./settings";
import {
  CLASS_SCROLL,
  CLASS_SCROLLING,
  buildColumn,
  forgetColumn,
  columnPageAt,
  columnScrolled,
  columnZoom,
  scrollColumnTo,
  setColumnZoom,
} from "./layout/scroll";
import {
  SELECTOR_DISPLAY,
  lightboxIsLoading,
  pressEscape,
} from "./stash/stash-lightbox";
import { centred, fitView, isZoomed } from "./layout/zoom";
import {
  onNavClick,
  onSpreadClick,
  onSpreadPress,
  onSpreadWheel,
  onTouchDown,
  pictureWidth,
  seekTo,
} from "./takeover-input";

export function sync(lightbox: Element): void {
  const gallery = current();
  if (!gallery) return;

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
  if (gallery.pairedWith !== pairingKey()) {
    gallery.screens = laidOut(gallery.pages);
    gallery.pairedWith = pairingKey();
    reader.shownAt = -1;
    relaid = true;
  }

  if (reader.place < 0) {
    reader.place = placeOf(gallery, lightbox);

    if (reader.place < 0 && gallery.pages.length > 1) {
      console.error(
        "[mangaReader] the lightbox is showing an image this plugin did not read, so " +
          "the spread view cannot follow it — turning itself off"
      );
      deactivate();
      return;
    }
  }

  ensureChrome(lightbox, chromeState(gallery, lightbox));
  lightbox.classList.add(CLASS_TAKEOVER);

  const at = screenNow(gallery);

  // The footer's own name for the page, which Stash cannot work out for itself: its
  // render is of the place it mounted at, and this half is the only thing that knows
  // where the reader is now. See footer.ts. Before the screen's own early return,
  // because a footer left stale is stale whatever the screen is doing.
  const page = pageAt(gallery, at);
  syncFooter(lightbox, page < 0 ? null : gallery.images[page] || null);

  // The same position said as a fraction of the book, and the one gesture that
  // crosses it. See progress.ts. In the third mode the bar is a column too, and it is
  // drawn in the picture area rather than in a row of its own.
  //
  // Whether there is a bar at all is the reader's setting, and a switch can be moved
  // while the lightbox is open — so a bar that is no longer wanted is taken *down*
  // rather than left where it was. That is also what gives the column its width back:
  // the room the fit leaves for the bar is measured from the bar, and a removed element
  // measures nothing. See refitIfReserveChanged, which is what notices.
  const scrolling = reader.settings.readingMode === "scroll";

  if (scrolling) {
    if (reader.settings.showProgress) {
      ensureProgress(lightbox, progressState(gallery, at, lightbox, relaid));
    } else {
      removeProgress(lightbox);
    }
    ensureColumn(lightbox, gallery);
    return;
  }

  removeColumn();
  if (at >= 0 && reader.settings.showProgress) {
    ensureProgress(lightbox, progressState(gallery, at, lightbox, relaid));
  } else {
    removeProgress(lightbox);
  }

  if (at < 0) return;

  if (
    at === reader.shownAt &&
    reader.container &&
    (reader.container.childElementCount || reader.awaiting === at)
  ) {
    return;
  }

  // Only now, with somewhere to draw: inserting the container is what hides the
  // carousel, and a gallery with nothing to show must not be left with a hidden
  // one and an empty screen of ours.
  ensureContainer(lightbox);
  if (!reader.container) return;

  draw(gallery.screens[at], at);
}

/**
 * Everything the progress bar draws from, gathered at the moment it is drawn.
 *
 * The page the chapter name is asked for is the *reader's* page number, and the
 * answer comes from the same membership rule the header's own name uses — see
 * chapterAt — so the bar cannot name a different chapter than the header does.
 */
export function progressState(
  gallery: MangaReaderGallery,
  at: number,
  lightbox: Element,
  relaid: boolean
): Parameters<typeof ensureProgress>[1] {
  const screen = gallery.screens[at];
  const scrolling = reader.settings.readingMode === "scroll";
  return {
    at: Math.max(pageAt(gallery, at), 0),
    total: gallery.pages.length,
    // The column's bar is a column too, and its extent is the picture area's rather
    // than a measurement of the pages — see progress.ts.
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
    idleMs: reader.settings.progressIdleMs,
    // …and the same fact said to the bar itself, which is where the width it was holding
    // is forgotten. See `lastWidth` in progress.ts.
    relaid,
    // The ticks, and only the ticks: "chapter marks" is a setting about the bar, so the
    // list the bar draws its marks from is the one that is emptied. What the drag's
    // bubble says comes from `chapterNameAt` below, which reads the chapters whatever
    // this says — a reader who turned the marks off has not asked the bar to stop
    // knowing where the chapters are.
    chapters: reader.settings.showChapterMarks ? gallery.chapters : [],
    chapterNameAt: (page) =>
      chapterAt(gallery.chapters, gallery.pages[page]?.id || "")?.title || "",
    handlers: {
      onSeek: (to: number) => seekTo(lightbox, to),
    },
  };
}

/**
 * Everything the header draws from, gathered at the moment it is drawn.
 *
 * The chapter the reader is in comes from the chapter's own list of images — an image
 * in no chapter is in none, and the header says so rather than naming the chapter
 * before it. That is the answer Stash's own header could not give, and one of the
 * reasons this one is the plugin's.
 */
export function chromeState(
  gallery: MangaReaderGallery,
  lightbox: Element
): Parameters<typeof ensureChrome>[1] {
  const at = screenNow(gallery);
  const image =
    at < 0 ? null : gallery.images[gallery.screens[at].start] || null;
  const pageId = gallery.pages[pageAt(gallery, at)]?.id || "";

  return {
    image,
    number: Math.max(reader.place, 0) + 1,
    total: gallery.pages.length,
    chapter: chapterAt(gallery.chapters, pageId),
    chapters: gallery.chapters,
    placed: gallery.chapters,
    settings: reader.settings,
    zoomed: zoomedNow(),
    handlers: {
      onResetZoom: () => {
        // Which of the two zooms is in hand is the mode's business, and the button
        // does not care: what a reader pressing it means is "back to the size the
        // pages fit at", in whichever of the two that is.
        reader.view = fitView();
        if (reader.settings.readingMode === "scroll") {
          refitColumn(1);
          reader.scrollTo = Math.max(reader.place, 0);
        }
        applyView();
        sync(lightbox);
      },
      onChapter: (to: number) => {
        reader.place = to;
        // A chapter is a page to go to, and in the column that means scrolling to it;
        // in the screen modes the next pass draws the screen it is in.
        if (reader.settings.readingMode === "scroll") reader.scrollTo = to;
        step();
      },
      onSetting: (next: Partial<MangaReaderSettings>) => {
        reader.settings = writeSettings(next);

        // Three of these settings are questions about how the pages are laid out —
        // one page or two, whether the cover stands alone, whether a wide page is a
        // spread — and every one of them has to re-lay the pages, or the reader
        // flips one and watches nothing happen until they reopen the lightbox. The
        // fade length is the one that is not: re-laying the pages because somebody
        // dragged a slider would redraw the screen they are looking at, for a setting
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
        sync(lightbox);
      },
      onOffset: (next) => {
        setOffset(gallery, next);
        reader.shownAt = -1;
        sync(lightbox);
      },
      onClose: () => pressEscape(),
    },
  };
}

/**
 * Starts listening for clicks on Stash's nav buttons, once per lightbox.
 *
 * In the capture phase on the lightbox itself, which is what puts this in front of
 * Stash's own React handler: React listens on the root container, and an event that
 * has already been stopped on the way down never reaches it.
 */
export function watchClicks(lightbox: Element): void {
  if (reader.clickRoot === lightbox) return;

  if (reader.clickRoot)
    reader.clickRoot.removeEventListener("click", onNavClick, true);

  lightbox.addEventListener("click", onNavClick, true);
  reader.clickRoot = lightbox;
}

/**
 * Creates the container, or puts it back if React has taken it away.
 *
 * Called only when there is something to draw, which is what makes a gallery with
 * nothing to show harmless: no container, and the carousel never hidden.
 */
export function ensureContainer(lightbox: Element): void {
  const display = lightbox.querySelector(SELECTOR_DISPLAY);

  if (!display) {
    deactivate();
    return;
  }

  watchClicks(lightbox);

  if (reader.container && reader.container.parentNode === display) return;

  if (reader.container) {
    reader.reinsers += 1;
    if (reader.reinsers > MAX_REINSERTS) {
      console.error(
        "[mangaReader] the lightbox keeps removing the reader's container — " +
          "turning the spread view off rather than fighting it"
      );
      deactivate();
      return;
    }
  }

  if (!reader.container) {
    reader.container = document.createElement("div");
    reader.container.className = CLASS_SPREAD;
    reader.container.addEventListener("click", onSpreadClick);
    reader.container.addEventListener("wheel", onSpreadWheel);
    reader.container.addEventListener("mousedown", onSpreadPress);
    // The same area, for a finger — see the touch section below. Pointer events rather
    // than touch ones, and gated on the pointer not being a mouse: the mouse keeps the
    // handlers above, unchanged.
    reader.container.addEventListener("pointerdown", onTouchDown);
    // The third mode's own way of moving the reader. Harmless in the other two: a
    // screen is not a scroll box and fires nothing.
    reader.container.addEventListener("scroll", onColumnScroll);
    // An image that has not arrived measures nothing, and the progress bar is as wide
    // as the pages: this is the one event that says they are here, since a picture
    // finishing is not a change to the document for the observer to see.
    reader.container.addEventListener(
      "load",
      () => {
        if (reader.root) sync(reader.root);
      },
      true
    );
  }

  // Stash's own layers above this one are positioned; this makes the display the
  // containing block for the container rather than the page.
  (display as HTMLElement).style.position = "relative";
  display.appendChild(reader.container);
  lightbox.classList.add(CLASS_ACTIVE);
}

/**
 * The gallery the column was built for, or null when no column is up.
 *
 * A column is not redrawn per pass the way a screen is: its rows are every page of
 * the gallery, and rebuilding them would throw away the reader's scroll position —
 * which in this mode *is* where they are.
 */

/**
 * The container that column was built into, which is not the same question.
 *
 * A lightbox that closes takes its container with it, and the next one is given a new
 * one — so a column remembered by the gallery alone would be a column this half
 * believed was already there, and a reader opening the same gallery twice would find an
 * empty picture area. That is not hypothetical: it is what happened, and switching the
 * mode back and forth inside one lightbox *hid* it, because that path goes through
 * removeColumn, which clears this. Compared as an element rather than tracked by
 * clearing it in the teardown, so that a teardown path which forgets cannot bring it
 * back.
 */
/** The page list the column was built from, so a revalidated one rebuilds it */

/**
 * A page the column is to be scrolled to, or null when nothing has asked.
 *
 * Written only by the things that *move* the reader: a turn, a chapter, the bar, and
 * the mode being entered. Never by the reader's own scrolling, because a request put
 * in by that would be this plugin undoing what they just did.
 */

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
 */
export function ensureColumn(
  lightbox: Element,
  gallery: MangaReaderGallery
): void {
  ensureContainer(lightbox);
  if (!reader.container) return;

  reader.container.classList.add(CLASS_SCROLL);
  // And the mode on the lightbox, for the one rule that is about Stash's own furniture
  // rather than this plugin's: the chevron that sits where this bar now is. See the
  // stylesheet.
  lightbox.classList.add(CLASS_SCROLLING);
  reader.container.style.transform = "";
  reader.view = fitView();

  let built = false;
  // **The pages, not only the gallery.** A revalidated gallery is rebuilt from a
  // fresh answer: same id and same container, a different list — and the column's
  // window and its offsets are that list's, so it is built again. A pass over a
  // cached gallery hands the same array back and changes nothing.
  if (
    reader.columnFor !== gallery.id ||
    reader.columnIn !== reader.container ||
    reader.columnPagesOf !== gallery.pages
  ) {
    buildColumn(reader.container, gallery.pages, (page) => pageUrl(page));
    reader.columnFor = gallery.id;
    reader.columnIn = reader.container;
    reader.columnPagesOf = gallery.pages;
    built = true;
    // Nothing to wait for: every row's height comes from the page's own shape, so the
    // column is complete the moment it is built.
    reader.awaiting = -1;
    // A fresh column at the size the pages fit at, like a fresh screen: the zoom is
    // this reader's for as long as they are reading, and coming back to the mode is
    // not asking for the last one. Here rather than above, because this runs on every
    // pass — and a reset on every pass is a zoom that never happens.
    refitColumn(1);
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
  if (to === null || to < 0) return;

  scrollColumnTo(reader.container, to);
}

/**
 * Takes the column away, for a mode that draws screens.
 *
 * Only when there is one: this is called on every pass of the other two modes, and
 * doing its work then — clearing the class, and the transform with it — would be this
 * function undoing the zoom on every pass of a lightbox that never had a column in it.
 */
export function removeColumn(): void {
  if (reader.columnFor === null) return;

  reader.columnFor = null;
  reader.columnIn = null;
  reader.columnPagesOf = null;
  forgetColumn();
  reader.scrollTo = null;
  reader.view = fitView();
  setColumnZoom(1);
  // And the screen is drawn again: while the column was up, nothing was drawn into
  // this container and `shownAt` still says the screen from before it — which the pass
  // would take for the screen already on show, leaving the reader the column's own rows
  // in a mode that has no column.
  reader.shownAt = -1;
  reader.container?.classList.remove(CLASS_SCROLL);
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
  if (reader.settings.readingMode !== "scroll" || !wanted()) return;

  const at = columnPageAt(reader.container);
  if (at < 0) return;

  columnScrolled(reader.container);

  if (at === reader.place) return;

  reader.place = at;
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
 * The page the reader is on in a gallery, by id, or null when they are not in it.
 *
 * Published for the Chapters tab, which cannot see the lightbox's own state and has
 * no business asking Stash's counter: the tab's form opens on the page somebody was
 * reading, and an *id* is what survives the two halves counting in different orders.
 */
export const readingPageIdNow = (galleryKey: string): string | null => {
  const gallery = reader.loaded.get(galleryKey);
  if (!gallery || reader.place < 0) return null;

  return gallery.pages[reader.place]?.id ?? null;
};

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

  gallery.chapters = placeChapters(chapters, gallery.pages);
  if (reader.root) sync(reader.root);
});

// The zoom's arithmetic, published the way the layout's and the chapters' are: it is
// pure, it is where a bug would hide from a DOM test, and a test that can call it
// directly is the cheaper way to pin it.

// The progress bar's arithmetic, published for the same reason the zoom's is: the
// fractions and the snapping are where a mistake would be invisible in a DOM test.
// The three the reader's own slider is on: the default above, the longest it can ask for,
// and the two ends of it that are not lengths of time.

/**
 * Fades a screen in as it arrives.
 *
 * Against the lightbox's own background, not over the page before it. A cross-fade
 * is smoother on a photograph and worse on everything else: two pages of text
 * superimposed are illegible soup for as long as it lasts, which is the opposite of
 * what a fade is for. The carousel is hidden rather than gone, so what shows through
 * is Stash's own backdrop.
 *
 * Whether it happens at all is the reader's setting — the pair of buttons in the
 * options panel — and how long it takes is FADE_MS, which is not. Skipped entirely
 * for a reader who has asked their system for less motion: this is decoration, and
 * decoration does not get to overrule that.
 */
export function fadeIn(element: HTMLElement): void {
  if (!reader.settings.fade) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  element.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: FADE_MS,
    easing: "ease-out",
  });
}

/**
 * Resolves when the browser can paint this image without a second jolt.
 *
 * `decode()` rejects for an image that failed, which is a settle too — a screen
 * must never be held back by a page that is not coming. A DOM without `decode` has
 * no loading state to report, so there is nothing to wait for.
 */
export function decodedImage(image: HTMLImageElement): Promise<unknown> {
  return typeof image.decode === "function"
    ? image.decode().catch(() => {})
    : Promise.resolve();
}

/**
 * Draws one screen, and warms the pages either side of it.
 *
 * The screen is built **detached** and shown in one step: the two images of a pair
 * are fetched in parallel and finish at different times, and a screen that appears
 * in two pieces is the flicker this avoids. Until both are ready — or the budget
 * runs out — whatever the reader is already looking at stays where it is, which for
 * a page turn means the page they just left. (On the first screen there is nothing
 * to keep, so there the wait is a blank.)
 */
export function draw(screen: MangaReaderScreen, at: number): void {
  if (!reader.container) return;

  // A fresh draw supersedes any wait in flight: whatever was being waited for is
  // not what is being drawn now. See `awaiting` for what the wait is for.
  reader.awaiting = -1;

  // In reading order: the earlier page first in the DOM, which for a
  // right-to-left book is the right-hand one — the stylesheet reverses them, so
  // the order here stays "as read" and the direction is one CSS rule.
  const boxes: HTMLElement[] = [];
  const images: HTMLImageElement[] = [];

  screen.pages.forEach((page, index) => {
    const box = document.createElement("div");
    box.className = CLASS_PAGE;

    const image = document.createElement("img");
    image.src = pageUrl(page);
    image.alt = String(screen.start + index + 1);
    image.decoding = "async";
    // A browser's own drag of an image is a drag of the *file*, and it swallows the
    // pointer moves a pan is made of. Stash's own images say the same.
    image.draggable = false;

    box.appendChild(image);
    boxes.push(box);
    images.push(image);
  });

  const mine = ++reader.drawGeneration;
  let revealed = false;
  const reveal = (): void => {
    // Superseded by a later turn, or the mode went off while waiting.
    if (revealed || mine !== reader.drawGeneration || !reader.container) return;
    revealed = true;

    // The wait is over, and the screen is a screen the container's children can
    // answer for again — which is what tells a container React has taken away from
    // one that is merely empty because nothing was drawn yet.
    if (reader.awaiting === at) reader.awaiting = -1;

    reader.container.textContent = "";
    // Where the reader is looking, one screen on: the middle of it, at whatever
    // zoom they were reading at. Stash does the same on its own image change, and
    // resetting it here — with the screen rather than with the turn — covers the
    // other ways a screen arrives: a chapter, a shift of the pairing, a re-lay.
    reader.view = centred(reader.view);
    applyView();

    reader.container.classList.toggle(CLASS_SINGLE, screen.pages.length === 1);
    boxes.forEach((box) => {
      reader.container?.appendChild(box);
    });
    fadeIn(reader.container);

    // The neighbours are warmed *after* this screen is up rather than alongside it:
    // they are four more images, and on a cold screen they would be competing for
    // the same bandwidth as the pair the reader is waiting for.
    preload(at);
  };

  // Already in the browser's cache — or a DOM that cannot say — means there is
  // nothing to wait for, and the screen goes up in the same tick as the turn.
  if (images.every((image) => image.complete !== false)) {
    reveal();
  } else {
    reader.awaiting = at;
    Promise.all(images.map(decodedImage)).then(reveal);
    window.setTimeout(reveal, REVEAL_BUDGET_MS);
  }

  reader.shownAt = at;

  const gallery = current();
  if (!reader.logged && gallery) {
    reader.logged = true;
    // One line per read, on the first gallery of the session: what was paired, and
    // where the switch that shifts it lives. The first thing to look at when the
    // pairs look wrong.
    console.info(
      "[mangaReader] " +
        gallery.screens.length +
        " screen(s) from " +
        gallery.pages.length +
        " page(s), offset " +
        (reader.settings.offset ? 1 : 0) +
        " — the lightbox's options menu can shift the pairing, and O does the same"
    );
  }
}

/**
 * Warms the images of the screens either side.
 *
 * A page turn that waits for its own bytes feels broken, and a screen is two
 * images rather than one. Nothing is awaited: this is the browser's cache being
 * filled, and with the version stamp on the URL (see pageUrl) what it fills is the
 * same entry Stash's own lightbox reads, so the next turn is a cache hit rather
 * than a fetch.
 */
export function preload(at: number): void {
  const gallery = current();
  if (!gallery) return;

  for (const step of [1, -1]) {
    const screen = gallery.screens[at + step];
    if (!screen) continue;

    for (const page of screen.pages) {
      const image = new Image();
      image.src = pageUrl(page);
    }
  }
}

/**
 * The page the reader is on, as the mode means it.
 *
 * The screen modes mean the page their *screen* begins with: a screen is what they
 * draw and what the counter counts, and a pair is one screen — so the header names the
 * chapter the reader came into the screen by, which is what it has always done. The
 * column has no screens: its pages are its own rows, and the page at the top *is* the
 * page the reader is on.
 *
 * One place, because three surfaces ask: the footer's name for the page, the bar's
 * position in the book, and the chapter the header shows.
 */
export function pageAt(gallery: MangaReaderGallery, at: number): number {
  if (reader.settings.readingMode === "scroll")
    return Math.max(reader.place, 0);
  return at < 0 ? -1 : gallery.screens[at].start;
}

/** The page the lightbox says it is on, 0-based, or null when it cannot be read */
/**
 * Where the reader is on screen, as a screen index, or -1 when it is nowhere yet.
 *
 * A screen is what the reader draws; `place` is a page. This is the one conversion
 * between them, and the only thing a turn has to know.
 */
export function screenNow(gallery: MangaReaderGallery): number {
  if (reader.place < 0) return -1;
  return screenAt(gallery.screens, reader.place);
}

/**
 * Stops drawing, and undoes everything drawing changed.
 *
 * Leaves the lightbox as it was found: the carousel visible again, the display's
 * positioning restored, the container gone. Nothing here assumes it is in a good
 * state — the mode can be turned off from the options menu at any moment, and the
 * lightbox may already be closing.
 */
export function deactivate(): void {
  if (reader.container) {
    reader.container.remove();
    reader.container = null;
  }

  // A new container is a new view — see ensureContainer, which is where it is made.
  // This much is for the container that had one: the lightbox is gone and nothing
  // should be waiting on its release.
  reader.view = fitView();
  reader.pressed = null;
  reader.held = false;

  // The header goes with the drawing, and the lightbox gets Stash's own back: the
  // class that hides its chrome is the one that carries this plugin's.
  if (reader.root) {
    removeChrome(reader.root);
    removeProgress(reader.root);
    reader.root.classList.remove(CLASS_TAKEOVER);
  }
  forgetOpenMenu();
  reader.place = -1;

  if (reader.root) {
    reader.root.classList.remove(CLASS_ACTIVE);
    const display = reader.root.querySelector(
      SELECTOR_DISPLAY
    ) as HTMLElement | null;
    if (display) display.style.position = "";
  }

  reader.shownAt = -1;
}

export function closeLightbox(): void {
  reader.handedFor = null;
  reader.place = -1;
  // Any read in flight belongs to the element being closed; a reopen starts its
  // own. The answer still checks the element, so this is a tidy-up, not the guard.
  reader.pending = null;
  forgetOpenMenu();

  if (reader.clickRoot) {
    reader.clickRoot.removeEventListener("click", onNavClick, true);
    reader.clickRoot = null;
  }

  deactivate();
  reader.root = null;
  reader.galleryId = null;
  reader.logged = false;
}

/**
 * Asks for a pass, for the changes that are nobody's DOM mutation.
 *
 * The pages are measured from their layout boxes, so anything that changes what they
 * are fitted to changes what the progress bar measures — and a resize or a
 * fullscreen change is not a change to the document for the observer to see.
 */
/**
 * The column's fit, applied — with the room the progress bar stands on left free.
 *
 * Every path that re-fits the column comes through here rather than calling
 * `setColumnZoom` directly, because the fit depends on the bar: it is drawn down the
 * side of the picture area, and a page fitted to the area's full width has its
 * right-hand edge under it. The reserve is measured rather than written down, so the
 * stylesheet's own numbers stay in the stylesheet.
 */
/**
 * The reserve the column was last fitted with, or null before it has been fitted at all.
 *
 * Kept so that a fit can be *re*-done when the number it was made from has changed — see
 * refitIfReserveChanged, which is the only reader of it.
 */

export function refitColumn(next: number): void {
  if (!reader.container) return;

  // The pages stay centred: the fit takes the bar's room off *both* sides of the width,
  // so the middle of a page stays the middle of the picture area and the bar gets the
  // same space on either hand. Nothing is padded or shifted — a page moved across to
  // make room is a page the reader has to find again.
  const reserve = barReserve(reader.container.getBoundingClientRect());
  reader.fittedWith = reserve;
  setColumnZoom(next, reserve);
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
  if (
    barReserve(reader.container.getBoundingClientRect()) !== reader.fittedWith
  ) {
    refitColumn(columnZoom());
  }
}

export function measureAgain(): void {
  // The column's fit is a measurement of the box rather than a share of it — a page is
  // only ever as wide as one screenful is tall — so a window that changed size has
  // changed it, and the rows are in pixels and would keep the old size without this.
  // The other two modes measure themselves as they draw; this one has nothing to draw.
  if (reader.settings.readingMode === "scroll") refitColumn(columnZoom());
  if (reader.root) sync(reader.root);
}

export function applyView(): void {
  if (!reader.container) return;

  // In the column there is no transform — the zoom is the pages' own width, and a
  // transform on a scroll box would leave its scroll range behind (see scroll.ts). The
  // class is toggled all the same, because what it says is that there is something here
  // to drag, which is true of a zoomed column: the drag scrolls it.
  if (reader.settings.readingMode !== "scroll") {
    reader.container.style.transform = `translate(${reader.view.x}px, ${reader.view.y}px) scale(${reader.view.zoom})`;
  }
  reader.container.classList.toggle(CLASS_ZOOMED, zoomedNow());
}

/** Whether the pages are drawn larger than the size they fit at, in either mode */
export function zoomedNow(): boolean {
  if (reader.settings.readingMode === "scroll") return columnZoom() !== 1;
  return isZoomed(reader.view);
}

/**
 * Draws the header again, because a zoom is a thing the header says something about.
 *
 * Through `sync` rather than at the header directly: it is the one path that decides
 * what is drawn, it is cheap when nothing has changed, and a second way in would be a
 * second set of conditions to keep in step with the first.
 */
export function redrawChrome(): void {
  if (reader.root) sync(reader.root);
}

/**
 * Shifts a gallery's pairing by one page, or puts it back, and remembers it.
 *
 * Two ways in — the key and the switch in the options menu — and both come through
 * here, so they cannot disagree about what the offset is.
 */
export function setOffset(gallery: MangaReaderGallery, next: boolean): void {
  reader.settings = writeSettings({ offset: next });

  // Laid out again here rather than left to the pass, because the turn that follows
  // (the O key) is arithmetic on the screens: they have to be this gallery's own
  // before it happens.
  gallery.screens = laidOut(gallery.pages);
  gallery.pairedWith = pairingKey();
  reader.shownAt = -1;

  step();
}

/**
 * The page the reader is on, as Stash's own router last reported it.
 *
 * `null` until the first report, which is the page as it already stands rather than
 * a move away from it — Stash dispatches on mount as well as on every change.
 */

/** Stash's "stash:location" payload, which is `Event.dispatch("location", ...)` */
export type LocationEvent = {
  detail?: { data?: { location?: { pathname?: string } } };
};

/**
 * **Leaving the page closes the lightbox.**
 *
 * Stash's lightbox is in its own state and not in the route, so a route change does
 * not take it away: a footer link, a chapter link or any other navigation would
 * leave the pages over whatever the reader landed on, and those images belong to the
 * gallery they came from. So a path change under an open lightbox is that lightbox's
 * cue to close, through the same Escape Stash's own close runs.
 *
 * **Back is no longer this one's business (0.32).** Stash now gives its lightbox a
 * history entry of its own and closes it on `popstate`; Back pops that entry without
 * changing the pathname, so this handler never sees it and the overlay goes with the
 * lightbox Stash closed. On 0.31.1 Back *did* move the page, and this was the close
 * that stopped the lightbox being left behind — it is still needed on 0.32 for
 * navigation, which Stash does not close (a router push fires no `popstate`, and the
 * provider sits above the routes).
 *
 * A change of *query* is not a move: the Images list re-sorts by writing `sortby`
 * into the URL with the lightbox open, and closing it there would be closing it for
 * a change it is already following.
 */
