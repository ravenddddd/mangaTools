/**
 * Keyboard, pointer, wheel and touch input for the reader takeover.
 *
 * @packageDocumentation
 */
import {
  WHEEL_TURN,
  wheelDelta,
  wheelEffect,
  wheelGesture,
  wheelPanDistance,
  wheelZoomFactor,
} from "./input/wheel";
import { pinchPoints, pinched, tapZone, touchGesture } from "./input/touch";
import {
  VIEW_CLICK_MS,
  isZoomed,
  panned,
  zoomed,
  zoomedAbout,
} from "./layout/zoom";
import {
  columnWidth,
  columnZoom,
  columnZoomLeft,
  zoomedBy,
} from "./layout/scroll";
import { screenEdge, stepsToAdjacent } from "./layout/spreads";
import {
  CLASS_NAVBUTTON,
  galleryIdFromPath,
  imageIdFromSrc,
  inFullscreen,
  isStashShortcutKey,
  pressEscape,
  sceneGalleryViewer,
} from "./stash/stash-lightbox";
import { CLASS_PAGE, CLASS_SCROLL_PAGE, pageSpan } from "./stage";
import {
  clearProgressDragClick,
  consumeProgressDragClick,
} from "./chrome/progress";
import { tapChrome } from "./chrome/reveal";
import { CLASS_TAKEOVER } from "./reader";
import { askAboutImage, current, step, wanted } from "./reader-gallery";
import {
  applyView,
  canPan,
  refitColumn,
  screenNow,
  redrawChrome,
  sync,
} from "./reader-render";
import { reader } from "./reader-state";
import {
  holdAutoPlay,
  pauseAutoPlay,
  autoPlayTurnBlocked,
  noteManualInteraction,
} from "./autoplay";
import { loadChunk, pageTotal } from "./paged";
import { keysBelongTo } from "@/ui/keyboard";
import { readSettings, turnsLeft } from "@/core/settings/reader";

/** Maps a turn in left-to-right reading order to the reader's chosen direction. */
function turnSign(forward: boolean): 1 | -1 {
  if (turnsLeft(readSettings())) return forward ? -1 : 1;
  return forward ? 1 : -1;
}

/**
 * The gallery card around an activated element, in either of Stash's card shapes.
 */
function closestGalleryCard(target: Element): Element | null {
  return typeof target.closest === "function"
    ? target.closest(".gallery-card, .GalleryWallCard")
    : null;
}

/**
 * Records the gallery a click or key press was inside, for the lightbox it may open.
 *
 * Only events that land inside a card — a gallery card on a scene's, a performer's
 * or a tag's page — are worth anything here. Every other event **clears** it: the
 * record describes the activation that may have opened a lightbox, and a later
 * click or key press elsewhere ends that. Keeping the last card's answer through
 * unrelated events is how a lightbox opened from a bare image got pinned to it —
 * see galleryOf, which also spends the answer on the lightbox it does open.
 *
 * @param event - The click or keypress event whose target is checked for a gallery card
 */
export function noteCardActivation(event: Event): void {
  const target = event.target as Element | null;
  if (!target || typeof target.closest !== "function") return;

  const link = closestGalleryCard(target)?.querySelector(
    'a[href^="/galleries/"]'
  );
  const id = galleryIdFromPath(link?.getAttribute("href") || "");
  reader.activatedCard = id
    ? { id, preview: target.closest(".preview-button") !== null }
    : null;
}

/**
 * Asks about the image under the pointer, before the click that opens the lightbox.
 *
 * **This is what removes the frame of Stash's own lightbox.** A scene page with
 * one gallery draws a bare image grid below its gallery card — the click chain is
 * `img.gallery-image < div.gallery < .tab-pane`, with no card or link above the
 * image — so there is nothing to read at click time, and the answer has to be in
 * hand before the lightbox appears. `pointerdown` is early enough: a click follows
 * it by a gesture, where the query takes a moment.
 *
 * Nothing happens on a gallery's own page, where the path already answers, or on
 * an ordinary image list such as `/images`, where the lightbox is not a gallery's.
 *
 * @param event - The pointerdown event on the image being clicked
 */
export function prefetchImage(event: Event): void {
  if ((event as MouseEvent).button !== 0) return;

  const target = event.target as Element | null;
  if (target?.tagName !== "IMG") return;
  if (closestGalleryCard(target)) return;
  if (!sceneGalleryViewer(target)) return;

  const imageId = imageIdFromSrc((target as HTMLImageElement).src || "");
  if (imageId) askAboutImage(imageId);
}

/** Whether the reader is currently drawing over the lightbox and owns its input. */
function ownsInput(): boolean {
  return wanted() && !!reader.root?.classList.contains(CLASS_TAKEOVER);
}

/**
 * Handles the arrows and swallows Stash's lightbox shortcuts while the reader
 * owns input.
 *
 * Listens on `window` in the capture phase so it runs before Stash's own handler
 * on `document`, and consumes every arrow the reader owns, even at the edges so
 * Stash's hidden carousel cannot move. Synthetic events are ignored via
 * `isTrusted`.
 *
 * @param event - The keydown event to handle
 */
export function onKeyDown(event: KeyboardEvent): void {
  if (!event.isTrusted || !ownsInput() || !reader.root) return;

  // Modifier chords belong to the browser and to focused controls. A checkbox
  // does not own the arrows — Stash leaves arrows for text fields and takes them
  // from everything else — but an input, select or contenteditable does.
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (keysBelongTo(event.target as HTMLElement | null)) return;

  // While Stash's chrome is hidden its carousel stays parked on the opening
  // image. Swallow Stash's delete and rating shortcuts so they cannot target
  // that image; canceling keydown also suppresses Mousetrap's keypress bindings.
  if (isStashShortcutKey(event.key)) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }

  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;

  // Stash's document handler still moves its hidden carousel on repeats and at
  // the book's edges, so consume every arrow the reader owns whether or not it
  // turns.
  event.preventDefault();
  event.stopPropagation();

  // Holding an arrow down repeats, and Stash's own handler ignores repeats for the
  // arrows: paging twice as fast while a key is held is not what it does, and this
  // plugin is not going to start.
  if (event.repeat) return;

  turnBy(reader.root, turnSign(event.key === "ArrowRight"));
}

/**
 * Turns the lightbox by one *screen* in `direction`, and says whether it moved.
 *
 * The one place a turn happens, so that the three ways to ask for one — this
 * plugin's arrow keys, Stash's nav buttons and a click on a page — cannot disagree
 * about what a turn is. `false` means there is no screen that way, which is
 * deliberately not the same as having moved: a caller that says something happened
 * when nothing did is worse than one that says nothing.
 *
 * @param lightbox - The lightbox root element to sync
 * @param direction - 1 to turn forward, -1 to turn back
 * @param automatic - Whether auto-play started the turn rather than the reader
 * @returns Whether the reader moved
 */
export function turnBy(
  lightbox: Element,
  direction: 1 | -1,
  automatic = false
): boolean {
  const gallery = current();
  if (!gallery) return false;
  if (!automatic) noteManualInteraction();

  // One page in the column, rather than a screenful: a screenful is however much
  // fits, which is a measurement and a different answer on every window — and a page
  // is what the counter counts and what a turn is called in the other two modes
  // ("left and right move a *screen*, not a page" is true there because a screen is
  // the unit there).
  if (readSettings().readingMode === "scroll") {
    const next = Math.min(
      Math.max(reader.place + direction, 0),
      pageTotal(gallery) - 1
    );
    if (next === reader.place) return false;

    reader.place = next;
    reader.scrollTo = next;
    sync(lightbox);
    return true;
  }

  const at = screenNow(gallery);
  if (at < 0) return false;

  const steps = stepsToAdjacent(gallery.screens, reader.place, direction);
  if (steps === 0) {
    const paging = gallery.paging;
    const target = paging ? screenEdge(gallery.screens, at, direction) : null;
    if (
      paging &&
      target !== null &&
      target >= 0 &&
      target < pageTotal(gallery)
    ) {
      holdAutoPlay();
      const from = reader.place;
      const settled = () =>
        reader.root === lightbox &&
        current() === gallery &&
        reader.place === from;
      void loadChunk(gallery, Math.floor(target / paging.chunkSize))
        .then((changed) => {
          if (!settled()) return;
          if (!changed) {
            pauseAutoPlay();
            return;
          }
          reader.place = target;
          step();
        })
        .catch((error: unknown) => {
          console.error("[mangaReader] could not load the next page:", error);
          pauseAutoPlay();
        });
    } else {
      autoPlayTurnBlocked(direction);
    }
    return false;
  }

  // Straight to it: the pages are all here, so a turn is where the reader is going
  // rather than an errand aimed at a lightbox that has to be waited for. `sync` draws
  // the screen the new place is in.
  holdAutoPlay();
  reader.place += steps;
  sync(lightbox);
  return true;
}

/**
 * How wide the pages on show are drawn, which is the width the progress bar takes.
 *
 * Measured from the page boxes (`offsetWidth`/`offsetLeft`, untouched by zoom) as
 * the span from leftmost to rightmost page. The boxes, not the images inside them:
 * a failed image collapses to its alt text while its box keeps the width reserved by
 * the aspect ratio, so measuring the image would shrink the bar to a few pixels.
 * Returns 0 when a screen has not fully sized yet or the container still shows
 * another layout's rows: a partial or stale measurement makes the bar jump. See
 * `lastWidth` in progress.tsx.
 *
 * @param pages - How many pages are on the screen; 0 when there are none
 * @returns The picture width in pixels, or 0 when not measurable
 */
export function pictureWidth(pages: number): number {
  if (!reader.container || pages <= 0) return 0;
  const span = pageSpan(reader.container);
  return span.complete ? span.width : 0;
}

/**
 * Moves the reader to a page, which is the third way the place moves.
 *
 * The reader's arrow keys and Stash's chevrons turn by a *screen*; a chapter jump
 * puts the place at a chapter's first page; this is the progress bar, which names a
 * page and expects the book to be open at whichever screen holds it. The page is
 * kept as asked for rather than rounded down to that screen's first page: the
 * counter in the header counts the page the reader chose, which is the page the bar
 * named all the while it was being dragged, and `screenNow` is what turns the page
 * into the screen to draw.
 *
 * @param lightbox - The lightbox root element to sync
 * @param at - The page index to move to
 */
export function seekTo(lightbox: Element, at: number): void {
  const gallery = current();
  if (!gallery) return;

  reader.place = Math.min(Math.max(at, 0), pageTotal(gallery) - 1);
  // The column goes where the seek asked: it is the only mode where the place and
  // what is on screen are two different things, so it is the only one that has to be
  // told. Idempotent, so a seek that changes nothing scrolls nowhere.
  if (readSettings().readingMode === "scroll") reader.scrollTo = reader.place;
  noteManualInteraction();

  sync(lightbox);
}

/**
 * The icon Stash put inside one of its nav buttons, or "" when there is none.
 *
 * Walked rather than queried, and by hand: the two buttons are the same component
 * twice, so this is what tells them apart, and `data-icon` is Font Awesome's own
 * attribute rather than a class of Stash's that could be renamed.
 *
 * @param button - Stash's nav button element to read the icon from
 * @returns The icon name, or "" when none is found
 */
export function navIcon(button: Element): string {
  for (const child of Array.from(button.children)) {
    const name = (child as HTMLElement).dataset?.icon;
    if (name) return name;
  }
  return "";
}

/**
 * Which way a click on Stash's nav buttons goes, or 0 for anything else.
 *
 * @param target - The click target, walked up to find a nav button
 * @returns 1 for forward, -1 for back, or 0 for anything else
 */
export function navDirection(target: Element | null): 1 | -1 | 0 {
  let el: Element | null = target;
  while (el && !el.classList?.contains(CLASS_NAVBUTTON)) el = el.parentElement;
  if (!el) return 0;

  const icon = navIcon(el);
  if (icon === "chevron-right") return 1;
  if (icon === "chevron-left") return -1;

  // An icon this plugin does not recognise: leave the button to Stash rather than
  // guess a direction from the order the two happen to be rendered in.
  return 0;
}

/**
 * Stash's own nav buttons, taken over the way its arrow keys are.
 *
 * They are Stash's buttons and they move one page, which in a two-page view is the
 * same screen — so a reader who clicks the chevrons sees nothing happen, twice. The
 * click is stopped before Stash's own handler sees it and the same turn an arrow
 * press starts is started instead.
 *
 * On the lightbox in the capture phase, because the buttons are Stash's and may be
 * re-rendered at any time: one listener that survives that is worth more than two
 * on elements that do not.
 *
 * @param event - The click event on Stash's nav buttons
 */
export function onNavClick(event: Event): void {
  if (!ownsInput() || !reader.container || !reader.root) return;

  const direction = navDirection(event.target as Element | null);
  if (!direction) return;

  // Stash's own handler still moves its hidden carousel at the book's edges, so
  // consume every recognised chevron click whether or not it turns.
  event.preventDefault();
  event.stopPropagation();
  turnBy(reader.root, turnSign(direction === 1));
}

/**
 * Whether an event landed on the picture area: the untransformed display or the
 * reader's own container inside it. Chrome overlays such as Stash's nav buttons
 * and the progress bar sit in the display too and are left alone.
 *
 * @param event - The event whose target is tested
 * @returns Whether the event belongs to the picture area
 */
function onPictureArea(event: Event): boolean {
  const target = event.target as Node | null;
  const container = reader.container;
  if (!target || !container) return false;
  return target === container.parentElement || container.contains(target);
}

/** A page image found under a pointer, and how it was found. */
interface PageHit {
  /** The page image under the pointer. */
  image: HTMLImageElement;
  /** The rectangle that matched, or null for a direct hit on the image. */
  rect: DOMRect | null;
  /** Whether the event landed on the image itself. */
  direct: boolean;
}

/** The image the pointer event itself landed on, if any. */
function directImageAt(event: MouseEvent): HTMLImageElement | null {
  const container = reader.container;
  const target = event.target as HTMLElement | null;
  if (!container || !target) return null;
  if (target.tagName !== "IMG" || !container.contains(target)) return null;
  return target as HTMLImageElement;
}

/**
 * The page image under a pointer event, including a page hidden while a turn is in
 * flight.
 *
 * A direct hit on an image answers by itself. Otherwise, the event may have landed
 * on the letterbox inside a page's box, or on the container after a pan moved the
 * page away; the image rectangles decide whether a page is really under the
 * pointer, rather than the full-height page box around it.
 *
 * @param event - The pointer event to hit-test
 * @returns The page image and the rect that matched, or null for blank space
 */
function pageHitAt(event: MouseEvent): PageHit | null {
  const container = reader.container;
  if (!container) return null;

  const direct = directImageAt(event);
  if (direct) return { image: direct, rect: null, direct: true };

  const contains = (rect: DOMRect) =>
    rect.width > 0 &&
    rect.height > 0 &&
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom;

  let unmeasured: PageHit | null = null;
  const images = Array.from(
    container.querySelectorAll<HTMLImageElement>("img")
  );
  for (const image of images) {
    const rect = image.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      if (contains(rect)) return { image, rect, direct: false };
      continue;
    }
    // Before layout or while the image is not yet measured, its page box is the
    // only geometry there is; do not let later measured images hide that fallback.
    if (!unmeasured) {
      const page = image.closest(
        `.${CLASS_PAGE}, .${CLASS_SCROLL_PAGE}`
      ) as HTMLElement | null;
      const pageRect = page?.getBoundingClientRect();
      if (pageRect && contains(pageRect)) {
        unmeasured = { image, rect: pageRect, direct: false };
      }
    }
  }
  return unmeasured;
}

/**
 * Closes the lightbox for a press that missed the pages, unless it is fullscreen.
 *
 * In fullscreen a click on the space around the pages does nothing at all: leaving
 * fullscreen is the header's button or Escape, and a reader who has filled the
 * screen with a book and then clicks the margin has asked for nothing.
 *
 * @param lightbox - The lightbox to close
 * @returns Whether it was closed
 */
function closeOnBlank(lightbox: Element): boolean {
  if (inFullscreen(lightbox)) return false;
  pressEscape();
  return true;
}

/**
 * A click on this plugin's own pages, and on the space around them.
 *
 * Both are Stash's behaviours, which the container would otherwise swallow by
 * covering the slide they used to land on:
 *
 *   - **on a page**: a single image turns by the half clicked, exactly as Stash's
 *     own image click does (LightboxImage.tsx). A paired screen turns by the image
 *     clicked instead: the left image goes left and the right image goes right,
 *     whichever half of it the pointer landed on.
 *   - **anywhere else**, the letterbox: Stash closes the lightbox when a click
 *     reaches the slide, and the whole slide is behind these pages — unless the
 *     lightbox is filling the screen, where a click on the margin asks for nothing
 *     and is given nothing.
 *
 * @param event - The click on the pages or the space around them
 */
export function onSpreadClick(event: Event): void {
  if (consumeProgressDragClick(event)) return;

  const lightbox = reader.root;
  if (!lightbox || !reader.container || !onPictureArea(event)) return;

  // **One touch, one page.** The browser sends a click after a tap and after a swipe,
  // and the touch handlers above have already turned the page (or decided not to):
  // letting this one through would turn a second. See onTouchUp.
  if (answeredByTouch(event)) return;

  // The release behind this click was not one of Stash's clicks — it was a pan, or a
  // press that lasted — and a press and a release on one element is a click whether
  // or not either of those is true. Turning the page as well would mean every drag
  // cost a page. See onSpreadRelease.
  if (reader.held) {
    reader.held = false;
    return;
  }

  // A page in the column is not something to turn: there is no page on either side of
  // it, only more of the same column, which the reader scrolls. The letterbox below
  // still closes the lightbox, so this is the one click that means nothing.
  const click = event as MouseEvent;
  const hit = pageHitAt(click);
  if (readSettings().readingMode === "scroll" && hit) return;

  if (!hit) {
    event.stopPropagation();
    closeOnBlank(lightbox);
    return;
  }

  // A pair has one image on each side: the image itself decides the direction
  // and the half clicked is ignored. A lone image keeps Stash's per-image half
  // rule. A direct hit on the image uses its `offsetX`; a hit found by geometry
  // uses the image's own rectangle. A width that cannot be compared goes forward,
  // which is the direction a click on a page means when there is nothing to read
  // into it.
  const { image, direct } = hit;
  const page = image.closest("." + CLASS_PAGE) as HTMLElement | null;
  const settings = readSettings();
  const screen = page?.parentElement;
  const siblings = screen
    ? Array.from(screen.querySelectorAll("." + CLASS_PAGE))
    : [];
  let physicalRight: boolean;
  if (settings.readingMode === "double" && page && siblings.length === 2) {
    const index = siblings.indexOf(page);
    physicalRight = turnsLeft(settings) ? index === 0 : index === 1;
  } else if (direct) {
    const width = image.offsetWidth;
    physicalRight = !width || click.offsetX >= width / 2;
  } else {
    const rect = hit.rect;
    physicalRight = rect ? click.clientX >= rect.left + rect.width / 2 : true;
  }
  if (turnBy(lightbox, turnSign(physicalRight))) event.stopPropagation();
}

/** How long the wheel is still before what it has travelled is forgotten */
export const WHEEL_REST_MS = 250;

/**
 * The wheel: turns a page, zooms, pans or scrolls according to the reader's
 * bindings for the reading mode in hand (see wheel.ts).
 *
 * Travel accumulates and a turn happens per WHEEL_TURN of it, keeping the
 * remainder, and is forgotten once the wheel has been still for WHEEL_REST_MS.
 * In the screen modes zoom is about the middle of the screen, not the pointer.
 * In the column it resizes the pages in place, keeping the reader's position.
 * The event is consumed even when the chord is off, so ctrl+wheel cannot zoom
 * the interface.
 *
 * On the pages every chord is the reader's. Over the lightbox's chrome and Stash's
 * controls only the modifier chords are: plain wheel there belongs to the control
 * under the pointer (a scrolling menu, a slider), while shift and ctrl keep the
 * reader's actions instead of doing nothing or letting the browser zoom.
 *
 * @param event - The wheel event over the lightbox
 */
export function onSpreadWheel(event: Event): void {
  const lightbox = reader.root;
  if (!lightbox || !reader.container) return;

  const wheel = event as WheelEvent;
  const gesture = wheelGesture(wheel);
  const onPages = onPictureArea(event);
  if (!onPages && gesture === "plain") return;
  if (!onPages) event.stopPropagation();

  const settings = readSettings();
  const scrolling = settings.readingMode === "scroll";
  const effect = wheelEffect(settings.wheel[gesture], scrolling);

  // In the column, plain scrolling is handed to the browser without taking the event.
  // A modifier chord bound to scroll cannot be the browser's own scrolling: ctrl is its
  // zoom and shift its horizontal scroll, so scroll the column here instead.
  if (effect === "scroll") {
    if (gesture === "plain") {
      noteManualInteraction();
      return;
    }
    wheel.preventDefault();
    const delta = wheelDelta(wheel);
    if (delta !== 0) {
      reader.container.scrollTop = (reader.container.scrollTop || 0) + delta;
      noteManualInteraction();
    }
    return;
  }

  // Everything below has taken the event. Ctrl is why it has to be taken even when the
  // chord has been turned off: that is where a browser puts its own page zoom, and a reader
  // who has unbound it did not ask to zoom the whole interface instead.
  wheel.preventDefault();
  if (effect === "none") return;
  const delta = wheelDelta(wheel);
  if (delta === 0) return;
  noteManualInteraction();

  if (effect === "zoom" && scrolling) {
    // Not the machinery the other two modes use, and it cannot be. There the zoom is a
    // transform over pages *fitted* to the screen, with slack in both directions to zoom
    // into; here the page is already as wide as the picture area, so what zooms is the page
    // itself — a transform on a scroll box would leave the scroll range where it was and put
    // the edges of a zoomed page out of reach. See the note on `zoom` in scroll.ts.
    const was = columnZoom();
    const next = zoomedBy(was, wheelZoomFactor(delta));
    if (next === was) return;

    // The same path a pinch takes, and for the same reasons: see zoomColumnTo.
    zoomColumnTo(next);
    return;
  }

  if (effect === "pan") {
    reader.view = panned(reader.view, 0, wheelPanDistance(delta));
    applyView();
    return;
  }
  if (effect === "zoom") {
    const wasZoomed = isZoomed(reader.view);
    reader.view = zoomed(reader.view, wheelZoomFactor(delta));
    applyView();
    if (isZoomed(reader.view) !== wasZoomed) redrawChrome();
    return;
  }
  reader.wheelRun += delta;
  restWheel();
  turnWithWheel(lightbox);
}

/** Restarts the wheel's rest timer, which forgets travel once the wheel is still */
function restWheel(): void {
  if (reader.wheelRest !== null) window.clearTimeout(reader.wheelRest);
  reader.wheelRest = window.setTimeout(() => {
    reader.wheelRest = null;
    reader.wheelRun = 0;
  }, WHEEL_REST_MS);
}

/**
 * Turns as many screens as the wheel has travelled.
 *
 * Like a click on a page, a wheel step starts its turn at once: an arrival
 * animation already running is replaced, not waited out, so a fast spin keeps
 * pace with the hand.
 */
function turnWithWheel(lightbox: Element): void {
  while (Math.abs(reader.wheelRun) >= WHEEL_TURN) {
    const forward = reader.wheelRun > 0;
    reader.wheelRun -= forward ? WHEEL_TURN : -WHEEL_TURN;

    // Nothing that way: keep nothing of what it travelled, or the next notch of the
    // same wheel would turn a page the reader is already on the edge of.
    if (!turnBy(lightbox, forward ? 1 : -1)) {
      reader.wheelRun = 0;
      return;
    }
  }
}

/**
 * A press on the pages, which is either the start of a pan or the start of a click.
 *
 * Which of the two it was is decided on the way out — see onSpreadRelease, which is
 * where Stash's rule lives — so both are watched from here. The move and the release
 * are on the document rather than on the pages: a drag that leaves the pages, or the
 * lightbox, is still a drag, and it has to end somewhere.
 *
 * @param event - The mousedown event that starts a press
 */
export function onSpreadPress(event: Event): void {
  clearProgressDragClick();
  const press = event as MouseEvent;
  if (!reader.root || !reader.container || !onPictureArea(event)) return;
  if (press.button !== 0) return;

  // **Only a press that lands on a page is a press on the pages.** Stash's own drag is
  // the *image's* handler, so pressing the backdrop, or the space beside a page in the
  // column, drags nothing there — and here the listener is on the whole picture area,
  // letterbox and margins included, so a drag from empty space moved the book. Which is
  // the same question onSpreadClick has always asked of a click, and the same answer.
  //
  // Nothing is remembered about a press like this: it is not a pan, and it is not a
  // *held* press either, so the click that follows it is a click — which is what the
  // letterbox's own click has to be, since closing the lightbox is Stash's.
  if (!directImageAt(press)) {
    reader.pressed = null;
    reader.dragFrom = null;
    reader.held = false;
    return;
  }
  noteManualInteraction();

  // In the column the press begins a *scroll* the reader makes with the pointer,
  // which is what a drag on a column of pages means: the same movement the wheel
  // makes, on the same scroll box, so the two cannot disagree about where the reader
  // is. Nothing is transformed — a pan is a transform, and this container scrolls.
  if (readSettings().readingMode === "scroll") {
    if (!reader.container) return;

    reader.dragFrom = {
      x: press.clientX,
      y: press.clientY,
      left: reader.container.scrollLeft || 0,
      top: reader.container.scrollTop || 0,
      at: press.timeStamp,
    };
    reader.held = false;
    press.preventDefault();
    document.addEventListener("mousemove", onSpreadMove);
    document.addEventListener("mouseup", onSpreadRelease);
    return;
  }

  reader.pressed = { x: press.clientX, y: press.clientY, at: press.timeStamp };
  reader.held = false;

  document.addEventListener("mousemove", onSpreadMove);
  document.addEventListener("mouseup", onSpreadRelease);
}

/**
 * Tracks pointer movement during a spread pan gesture.
 *
 * @param event - The mousemove event during the drag
 */
export function onSpreadMove(event: Event): void {
  if (!reader.container) return;

  // The column's drag: the box follows the pointer, which is a scroll like any other
  // — and this is why it needs no guard against the wheel. Both of them move the same
  // scroll position, so neither can be surprised by the other.
  if (reader.dragFrom) {
    noteManualInteraction();
    const drag = event as MouseEvent;
    reader.container.scrollLeft =
      reader.dragFrom.left - (drag.clientX - reader.dragFrom.x);
    reader.container.scrollTop =
      reader.dragFrom.top - (drag.clientY - reader.dragFrom.y);

    // Anything at all is a drag, so the release after one is not a click on a page.
    reader.held = true;
    return;
  }

  if (!reader.pressed) return;

  const move = event as MouseEvent;
  const dx = move.clientX - reader.pressed.x;
  const dy = move.clientY - reader.pressed.y;

  // Anything at all is a drag: Stash's own test is whether the pointer is where it
  // went down, to the pixel, because a hand that meant to click does not move.
  reader.held = true;

  // The pages follow the pointer by the distance moved *since the last event*, so
  // that a long drag does not chase one accumulated offset from where it began.
  reader.pressed.x = move.clientX;
  reader.pressed.y = move.clientY;

  reader.view = panned(reader.view, dx, dy);
  applyView();
}

/**
 * Finishes a spread pan gesture and decides whether it was a click.
 *
 * @param event - The mouseup event that ends the gesture
 */
export function onSpreadRelease(event: Event): void {
  detachMouseDrag();

  // Stash's other half: a press that lasted is not the tap that turns a page, even
  // if the pointer stayed put. A reader who pressed and thought better of it has
  // asked for nothing.
  const release = event as MouseEvent;
  const from = reader.dragFrom || reader.pressed;
  if (from && release.timeStamp - from.at > VIEW_CLICK_MS) reader.held = true;

  reader.dragFrom = null;
  reader.pressed = null;
}

/** How long after a touch its click may still arrive */
const TOUCH_CLICK_GRACE_MS = 500;

/**
 * Swallows the click a touch sends after it has closed the lightbox, so the click
 * cannot reach whatever is underneath now the lightbox is gone. It disarms on the
 * click, on the next press or key, or after the touch-click grace in case no click
 * follows.
 */
function suppressNextClick(): void {
  let timer = 0;
  function cleanup(): void {
    document.removeEventListener("click", swallow, true);
    document.removeEventListener("pointerdown", cleanup, true);
    document.removeEventListener("keydown", cleanup, true);
    window.clearTimeout(timer);
  }
  function swallow(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    cleanup();
  }

  document.addEventListener("click", swallow, true);
  document.addEventListener("pointerdown", cleanup, true);
  document.addEventListener("keydown", cleanup, true);
  timer = window.setTimeout(cleanup, TOUCH_CLICK_GRACE_MS);
}

/**
 * A screen point in the pages' own space — from the container's middle, before the
 * transform. What a zoom about a point needs: see zoomedAbout in zoom.ts.
 *
 * @param x - Horizontal position in client pixels
 * @param y - Vertical position in client pixels
 * @returns The point relative to the container's centre in untransformed page space
 */
export function localPoint(
  x: number,
  y: number
): {
  /** Horizontal offset from the container's centre, in untransformed page space. */
  x: number;
  /** Vertical offset from the container's centre, in untransformed page space. */
  y: number;
} {
  if (!reader.container) return { x: 0, y: 0 };
  const rect = reader.container.getBoundingClientRect();
  const zoom = reader.view.zoom || 1;
  return {
    x: (x - ((rect.left || 0) + (rect.width || 0) / 2)) / zoom,
    y: (y - ((rect.top || 0) + (rect.height || 0) / 2)) / zoom,
  };
}

/**
 * The zoom the column should be drawn at, keeping the reader where they were.
 *
 * @param next - The new column zoom factor
 */
export function zoomColumnTo(next: number): void {
  const lightbox = reader.root;
  if (!reader.container || !(next > 0)) return;

  const was = columnZoom();
  if (Math.abs(next - was) < 1e-6) return;

  // Where the reader is *in the column*, read before the pages change size — a read
  // forces the layout, so read after it and this is already the clamped new position
  // rather than the one they were reading at.
  const container = reader.container;
  const viewport = container.clientWidth;
  const beforeWidth = Math.max(viewport, columnWidth());
  const wasAt = {
    top: container.scrollTop || 0,
    left: container.scrollLeft || 0,
  };

  refitColumn(next);

  // Put back in proportion: a row's height is its width times its own ratio, so a
  // zoom multiplies *every* height by the same factor — the position that keeps the
  // same words under the eyes is the old one times that factor. Snapping to the
  // page's own top instead is a reader in the middle of a long page thrown back to
  // the beginning of it. Horizontally the column is centred, so keep the viewport's
  // centre point rather than scaling from the left edge.
  container.scrollTop = wasAt.top * (next / was);
  container.scrollLeft = columnZoomLeft(
    wasAt.left,
    viewport,
    beforeWidth,
    Math.max(viewport, columnWidth())
  );

  if (lightbox) sync(lightbox);
}

/**
 * **The pages as a finger reads them.**
 *
 * Pointer events, and only for pointers that are not a mouse: the mouse keeps the
 * click and drag handlers, so desktop input does not go through any of this. The
 * stylesheet decides what the browser may do with a touch — `touch-action: none`
 * over the pages, `pan-y` over the column.
 *
 *   - **tap** on a page in the outer thirds: back and forward;
 *   - **tap** outside the pages: close the lightbox, unless fullscreen;
 *   - **swipe** (48px, mostly horizontal): a page turn;
 *   - **two fingers**: a pinch about the point between them;
 *   - **drag while zoomed**: a pan, as with the mouse.
 *
 * A click follows a tap, always. Each gesture answers for itself and records that it
 * did; the click handler swallows the click that follows — one touch, one page. See
 * answeredByTouch.
 *
 * @param event - The pointerdown event on a touch pointer
 */
export function onTouchDown(event: Event): void {
  const down = event as PointerEvent;
  if (down.pointerType === "mouse") return;
  clearProgressDragClick();
  if (!wanted() || !reader.root || !reader.container) return;
  if (!onPictureArea(event)) return;
  noteManualInteraction();

  reader.touches.set(down.pointerId, {
    x: down.clientX,
    y: down.clientY,
  });

  if (reader.touches.size === 1) {
    reader.touchDown = {
      x: down.clientX,
      y: down.clientY,
      at: down.timeStamp,
      multi: false,
    };
    reader.touchPan = { x: down.clientX, y: down.clientY };
  } else if (reader.touches.size === 2) {
    // A second finger ends the tap or swipe the first had begun: this is a pinch, and
    // a page turn on the way out of it would be one nobody asked for.
    if (reader.touchDown) reader.touchDown.multi = true;
    const [a, b] = [...reader.touches.values()];
    const at = pinchPoints(a, b);
    reader.pinch =
      readSettings().readingMode === "scroll"
        ? {
            startZoom: columnZoom(),
            startDistance: at.distance,
            anchor: { x: 0, y: 0 },
            view: reader.view,
          }
        : {
            startZoom: reader.view.zoom,
            startDistance: at.distance,
            anchor: localPoint(at.x, at.y),
            view: reader.view,
          };
  }

  document.addEventListener("pointermove", onTouchMove);
  document.addEventListener("pointerup", onTouchUp);
  document.addEventListener("pointercancel", onTouchUp);
}

/**
 * The fingers moved: a pinch, or a pan when the pages are zoomed.
 *
 * @param event - The pointermove event for a tracked touch
 */
export function onTouchMove(event: Event): void {
  const move = event as PointerEvent;
  if (!reader.touches.has(move.pointerId)) return;

  reader.touches.set(move.pointerId, {
    x: move.clientX,
    y: move.clientY,
  });
  noteManualInteraction();

  // A pinch is read from the two fingers that are down, whatever the first one did.
  if (reader.pinch && reader.touches.size >= 2) {
    const [a, b] = [...reader.touches.values()];
    const at = pinchPoints(a, b);
    const pinch = reader.pinch;
    const zoom = pinched(pinch.startZoom, pinch.startDistance, at.distance);

    if (readSettings().readingMode === "scroll") {
      zoomColumnTo(zoom);
      return;
    }

    if (zoom === reader.view.zoom) return;
    const wasZoomed = isZoomed(reader.view);
    reader.view = zoomedAbout(pinch.view, zoom, pinch.anchor);
    applyView();
    if (isZoomed(reader.view) !== wasZoomed) redrawChrome();
    return;
  }

  if (!reader.touchDown || reader.touchDown.multi) return;

  const from = reader.touchPan || reader.touchDown;
  const dx = move.clientX - from.x;
  const dy = move.clientY - from.y;
  reader.touchPan = { x: move.clientX, y: move.clientY };

  if (readSettings().readingMode === "scroll") {
    // The column's vertical scrolling is the browser's own; its sides are still out
    // of reach because touch-action allows only vertical panning, so a zoomed or
    // overflowing column pans horizontally here instead.
    const container = reader.container;
    if (container && canPan()) {
      container.scrollLeft = (container.scrollLeft || 0) - dx;
    }
    return;
  }
  if (!canPan()) return;

  reader.view = panned(reader.view, dx, dy);
  applyView();
}

function detachMouseDrag(): void {
  document.removeEventListener("mousemove", onSpreadMove);
  document.removeEventListener("mouseup", onSpreadRelease);
}

function detachTouch(): void {
  document.removeEventListener("pointermove", onTouchMove);
  document.removeEventListener("pointerup", onTouchUp);
  document.removeEventListener("pointercancel", onTouchUp);
}

/** Abandons any gesture in flight, with the document listeners it left behind */
export function cancelGestures(): void {
  detachMouseDrag();
  detachTouch();

  if (reader.wheelRest !== null) {
    window.clearTimeout(reader.wheelRest);
    reader.wheelRest = null;
  }
  reader.wheelRun = 0;
  reader.touches.clear();
  reader.touchDown = null;
  reader.touchPan = null;
  reader.pinch = null;
  reader.touchAnsweredAt = 0;
  reader.dragFrom = null;
  reader.pressed = null;
  reader.held = false;
}

/**
 * The last finger lifted, or was cancelled: what the gesture was is decided here.
 *
 * @param event - The pointerup or pointercancel event that ends a touch
 */
export function onTouchUp(event: Event): void {
  const up = event as PointerEvent;
  if (!reader.touches.has(up.pointerId)) return;

  reader.touches.delete(up.pointerId);

  if (reader.touches.size > 0) {
    // One of two fingers left: the pinch is over, and the finger still down may pan —
    // but it is not the start of a new tap.
    reader.touchDown = null;
    reader.touchPan = null;
    reader.pinch = null;
    return;
  }

  detachTouch();

  const wasPinch = reader.pinch !== null;
  const start = reader.touchDown;
  reader.touchDown = null;
  reader.touchPan = null;
  reader.pinch = null;

  // Every touch that ends here answers for itself, so the click that follows is not
  // this page's business. See answeredByTouch and onSpreadClick.
  reader.touchAnsweredAt = up.timeStamp;

  if (up.type === "pointercancel" || !start || start.multi || wasPinch) return;
  if (!reader.root) return;

  const lightbox = reader.root;
  const dx = up.clientX - start.x;
  const dy = up.clientY - start.y;
  const gesture = touchGesture(dx, dy, up.timeStamp - start.at);

  if (gesture === "tap") {
    if (tapChrome(lightbox, up.clientX, up.clientY)) return;

    if (!pageHitAt(up)) {
      if (closeOnBlank(lightbox)) suppressNextClick();
      return;
    }

    tapAt(lightbox, up.clientX);
    return;
  }

  if (gesture !== "forward" && gesture !== "back") return;

  // A drag on a zoomed or overflowing screen, or a zoomed column, is a pan, and a
  // pan does not turn pages.
  if (canPan()) return;

  turnBy(lightbox, turnSign(gesture === "forward"));
}

/**
 * A tap on a third of the screen: one page, or nothing in the middle.
 *
 * @param lightbox - The lightbox root element
 * @param x - The tap's horizontal position in client pixels
 */
export function tapAt(lightbox: Element, x: number): void {
  if (!reader.container) return;

  // A page in the column is not something to turn, exactly as a mouse click there is
  // not: there is only more of the same column on either side of it.
  if (readSettings().readingMode === "scroll") return;

  const rect = reader.container.getBoundingClientRect();
  const zoom = reader.view.zoom || 1;
  const width = (rect.width || 0) / zoom;
  const centre = (rect.left || 0) + (rect.width || 0) / 2 - reader.view.x;
  const zone = tapZone(x, centre - width / 2, width);
  if (!zone) return;

  turnBy(lightbox, turnSign(zone === 1));
}

/**
 * Whether the click in hand is the one a touch already answered for.
 *
 * @param event - The click event being checked
 * @returns Whether a recent touch already answered for this click
 */
export function answeredByTouch(event: Event): boolean {
  if (reader.touchAnsweredAt === 0) return false;

  const within =
    event.timeStamp - reader.touchAnsweredAt < TOUCH_CLICK_GRACE_MS;
  if (within) reader.touchAnsweredAt = 0;
  return within;
}
