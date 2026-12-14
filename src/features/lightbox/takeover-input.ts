/** Keyboard, pointer, wheel and touch input for the reader takeover. */
import type { MangaReaderWheelAction, MangaReaderWheelGesture } from "./types";
import { wheelDelta, wheelEffect, wheelGesture } from "./input/wheel";
import {
  TOUCH_ZOOM,
  isDoubleTap,
  pinchPoints,
  pinched,
  tapZone,
  touchGesture,
} from "./input/touch";
import {
  VIEW_CLICK_MS,
  VIEW_PAN_STEP,
  VIEW_STEP,
  fitView,
  isZoomed,
  panned,
  zoomed,
  zoomedAbout,
} from "./layout/zoom";
import { columnZoom, zoomedBy } from "./layout/scroll";
import { stepsToAdjacent } from "./layout/spreads";
import {
  CLASS_NAVBUTTON,
  galleryIdFromPath,
  inFullscreen,
  pressEscape,
} from "./stash/stash-lightbox";
import { CLASS_PAGE } from "./takeover";
import { askAboutImage, current, wanted } from "./takeover-gallery";
import {
  applyView,
  refitColumn,
  screenNow,
  setOffset,
  redrawChrome,
  sync,
} from "./takeover-render";
import { reader } from "./takeover-state";

export function keysBelongTo(target: HTMLElement | null): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;

  const tag = target.tagName;
  if (tag === "TEXTAREA") return true;
  if (tag !== "INPUT") return false;

  const type = ((target as HTMLInputElement).type || "text").toLowerCase();
  return (
    [
      "date",
      "datetime-local",
      "email",
      "month",
      "number",
      "password",
      "range",
      "search",
      "tel",
      "text",
      "time",
      "url",
      "week",
    ].indexOf(type) !== -1
  );
}

/**
 * Handles the arrows while the spread view is up, and the offset key.
 *
 * Listens on `window` **in the capture phase**, which is what puts it in front of
 * the lightbox's own handler on `document`: the event path runs window, then
 * document, then the target. The event is then stopped there, and this plugin
 * moves the lightbox itself — by whole screens rather than by pages, which is the
 * whole point of the mode.
 *
 * Events this plugin dispatched are ignored, by `isTrusted`: they are how the
 * lightbox is moved (see pressArrow), they are what was asked for already, and
 * handling them again would double every step.
 */
/**
 * Records the gallery a click was inside, for the lightbox that click may open.
 *
 * Only clicks that land inside a card — the image grids a scene's, a performer's or
 * a tag's page draws — are worth anything here. Every other click **clears** it:
 * the record describes the click that may have opened a lightbox, and a later
 * click elsewhere ends that. Keeping the last card's answer through unrelated
 * clicks is how a lightbox opened from a bare image got pinned to it — see
 * galleryOf, which also spends the answer on the lightbox it does open.
 */
export function noteClickedCard(event: Event): void {
  const target = event.target as Element | null;
  if (!target || typeof target.closest !== "function") return;

  const link = target
    .closest(".gallery-card")
    ?.querySelector('a[href^="/galleries/"]');
  const match = /^\/galleries\/(\d+)/.exec(link?.getAttribute("href") || "");
  reader.clickedGalleryId = match ? match[1] : null;
}

/**
 * Asks about the image under the pointer, before the click that opens the lightbox.
 *
 * **This is what removes the frame of Stash's own lightbox.** The user's scene page
 * draws its galleries as bare image grids — the click chain is `img.gallery-image <
 * div.gallery < .tab-pane`, with no card and no link anywhere above the image — so
 * there is nothing to read at click time, and the answer has to be in hand before
 * the lightbox appears. `pointerdown` is early enough: a click follows it by a
 * gesture, where the query takes a moment.
 *
 * Nothing happens on a gallery's own page, where the path already answers.
 */
export function prefetchImage(event: Event): void {
  if (galleryIdFromPath(window.location.pathname)) return;

  const target = event.target as HTMLImageElement | null;
  const imageId = /\/image\/([^/]+)\//.exec(target?.src || "")?.[1];
  if (imageId) askAboutImage(imageId, () => {});
}

export function onKeyDown(event: KeyboardEvent): void {
  if (!event.isTrusted || !wanted() || !reader.root) return;

  const lightbox = reader.root;
  const gallery = current();
  if (!gallery) return;

  if (event.key === "o" || event.key === "O") {
    if (event.repeat) return;
    // The shift is a shift of the pairing, and the column has no pairing to shift.
    if (reader.settings.readingMode !== "double") return;

    setOffset(gallery, !reader.settings.offset);

    event.preventDefault();
    event.stopPropagation();
    return;
  }

  // **Stash 0.32 gives its lightbox a `d d` delete shortcut.** In takeover mode
  // Stash's carousel is not what is on screen: its index stays where the plugin
  // handed the list over while the reader advances its own `place`, so the second
  // `d` would open Stash's delete dialog on a different image from the one being
  // read — and the dialog deletes what it names. The plugin has no delete of its
  // own, so the key is swallowed rather than misdirected; a reader who wants it can
  // read with Stash's lightbox. Nothing is bound to `d` on 0.31.1, so this is inert
  // there, and a focused text control keeps its own keys.
  if (
    (event.key === "d" || event.key === "D") &&
    !keysBelongTo(event.target as HTMLElement | null)
  ) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }

  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;

  // Holding an arrow down repeats, and Stash's own handler ignores repeats for the
  // arrows: paging twice as fast while a key is held is not what it does, and this
  // plugin is not going to start.
  if (event.repeat) return;

  // **The focused control owns the keys typed into it.** A checkbox is not one of
  // these — Stash itself leaves the arrows for a text field and takes them from
  // everything else — but a text field or a slider is, and the reader has no
  // business turning a page while somebody is typing.
  if (keysBelongTo(event.target as HTMLElement | null)) return;

  // Nothing that way: leave the event to Stash, which will do exactly as much,
  // which is nothing. Consuming it here would only be a lie about having moved.
  if (!turnBy(lightbox, event.key === "ArrowRight" ? 1 : -1)) return;

  event.preventDefault();
  event.stopPropagation();
}

/**
 * Turns the lightbox by one *screen* in `direction`, and says whether it moved.
 *
 * The one place a turn happens, so that the three ways to ask for one — this
 * plugin's arrow keys, Stash's nav buttons and a click on a page — cannot disagree
 * about what a turn is. `false` means there is no screen that way, which is
 * deliberately not the same as having moved: a caller that says something happened
 * when nothing did is worse than one that says nothing.
 */
export function turnBy(lightbox: Element, direction: 1 | -1): boolean {
  const gallery = current();
  if (!gallery) return false;

  // One page in the column, rather than a screenful: a screenful is however much
  // fits, which is a measurement and a different answer on every window — and a page
  // is what the counter counts and what a turn is called in the other two modes
  // ("left and right move a *screen*, not a page" is true there because a screen is
  // the unit there).
  if (reader.settings.readingMode === "scroll") {
    const next = Math.min(
      Math.max(reader.place + direction, 0),
      gallery.pages.length - 1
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
  if (steps === 0) return false;

  // Straight to it: the pages are all here, so a turn is where the reader is going
  // rather than an errand aimed at a lightbox that has to be waited for. `sync` draws
  // the screen the new place is in.
  reader.place += steps;
  sync(lightbox);
  return true;
}

/**
 * How wide the pages on show are drawn, which is the width the progress bar takes.
 *
 * Measured from the *layout* box of each image — `offsetWidth` and `offsetLeft`,
 * neither of which the zoom's transform touches — and taken as the span from the
 * leftmost edge to the rightmost, so a pair measures as the pair and a lone page as
 * itself. Nothing has been laid out yet on the first pass of a fresh lightbox, and a
 * width of zero is answered for in the stylesheet: the track's own maximum keeps it
 * from drawing wider than the row it is in.
 *
 * **Every image on screen has to have a size before any of this counts.** The two
 * pages of a screen arrive one at a time, and the first to land measures as itself:
 * half a pair is not the width of a pair, and taking that measurement is what made
 * the bar narrow to one page and then jump back out — a bar "collapsing", and only
 * ever in double-page mode, since on a single page the one image landing *is* the
 * whole measurement. A partial measurement is no measurement, so this answers zero
 * and the bar holds the width it had, exactly as it does for a screen that has
 * measured nothing at all. See `lastWidth` in progress.ts.
 *
 * **And it measures the pages of a *screen*, not whatever the container happens to be
 * holding.** A container on its way from one layout to another still holds the last
 * one's: the column's rows, each of them a page as wide as the whole picture area, for
 * as long as it takes the new screen's images to arrive. Those are not pages on show in
 * any sense — a column's row is not a page of a screen, and its width is the *fit*
 * rather than the page's own — and measuring them is what made the bar come out at very
 * nearly the full length of the picture area, together with pages that were themselves
 * still the column's, for a few frames after a reader left the column.
 *
 * The class is what tells them apart, and it is the class a *page of a screen* wears:
 * the boxes `draw` builds, one per page, which a column's rows never are.
 */
export function pictureWidth(pages: number): number {
  if (!reader.container || pages <= 0) return 0;

  // Two queries rather than one descendant selector, because the tests' DOM answers a
  // selector of one class and a selector of one tag, and nothing with a space in it —
  // and because this is what it means: the boxes a screen is made of, and the picture in
  // each. A column's row is not one of these boxes.
  const images = Array.from(
    reader.container.querySelectorAll("." + CLASS_PAGE)
  ).flatMap((box) => Array.from(box.querySelectorAll("img")) as HTMLElement[]);
  if (!images.length) return 0;

  for (const image of images) {
    if (!image.offsetWidth) return 0;
  }

  let left = Number.POSITIVE_INFINITY;
  let right = 0;

  for (const image of images) {
    left = Math.min(left, image.offsetLeft);
    right = Math.max(right, image.offsetLeft + image.offsetWidth);
  }

  return right > left ? right - left : 0;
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
 */
export function seekTo(lightbox: Element, at: number): void {
  const gallery = current();
  if (!gallery) return;

  reader.place = Math.min(Math.max(at, 0), gallery.pages.length - 1);
  // The column goes where the seek asked: it is the only mode where the place and
  // what is on screen are two different things, so it is the only one that has to be
  // told. Idempotent, so a seek that changes nothing scrolls nowhere.
  if (reader.settings.readingMode === "scroll") reader.scrollTo = reader.place;

  sync(lightbox);
}

/**
 * The icon Stash put inside one of its nav buttons, or "" when there is none.
 *
 * Walked rather than queried, and by hand: the two buttons are the same component
 * twice, so this is what tells them apart, and `data-icon` is Font Awesome's own
 * attribute rather than a class of Stash's that could be renamed.
 */
export function navIcon(button: Element): string {
  for (const child of Array.from(button.children)) {
    const name = (child as HTMLElement).dataset?.icon;
    if (name) return name;
  }
  return "";
}

/** Which way a click on Stash's nav buttons goes, or 0 for anything else */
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
 */
export function onNavClick(event: Event): void {
  if (!wanted() || !reader.container || !reader.root) return;

  const direction = navDirection(event.target as Element | null);
  if (!direction) return;

  if (turnBy(reader.root, direction)) {
    event.preventDefault();
    event.stopPropagation();
  }
}

/**
 * Whether an event landed on a page or on the space around one.
 *
 * The two are told apart by the event's own target, and both halves of this module need
 * the answer: a **click** on the letterbox is Stash's close and a click on a page turns
 * it, and a **press** on the letterbox is nothing at all — Stash's drag is the image's
 * own handler, so dragging from beside a page does not move the book there, and it did
 * here for as long as this listener was on the whole picture area.
 */
export function isOnPage(event: Event): boolean {
  return (event.target as HTMLElement | null)?.tagName === "IMG";
}

/**
 * A click on this plugin's own pages, and on the space around them.
 *
 * Both are Stash's behaviours, which the container would otherwise swallow by
 * covering the slide they used to land on:
 *
 *   - **on a page**: the right half turns forward and the left half back, exactly
 *     as Stash's own image click does (LightboxImage.tsx). Read per image, as Stash
 *     reads it, rather than per screen — a pair is two images and each half of each
 *     one goes the way the reader who clicked it meant.
 *   - **anywhere else**, the letterbox: Stash closes the lightbox when a click
 *     reaches the slide, and the whole slide is behind these pages — unless the
 *     lightbox is filling the screen, where a click on the margin asks for nothing
 *     and is given nothing.
 */
export function onSpreadClick(event: Event): void {
  const lightbox = reader.root;
  if (!lightbox || !reader.container) return;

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
  if (reader.settings.readingMode === "scroll" && isOnPage(event)) return;

  if (!isOnPage(event)) {
    // In fullscreen, a click on the space around the pages does nothing at all.
    // Leaving fullscreen is the header's button or Escape, and nobody asking for a
    // page turn hits the letterbox by accident — whereas a reader who has filled the
    // screen with a book and then clicks the margin has asked for nothing, and being
    // given their browser back is not nothing.
    if (inFullscreen(lightbox)) {
      event.stopPropagation();
      return;
    }

    event.stopPropagation();
    pressEscape();
    return;
  }

  // `offsetX` is the click's place inside the image itself, which is how Stash
  // reads it too: per image, not per screen. A width that cannot be compared —
  // nothing laid out yet — goes forward, which is the direction a click on a page
  // means when there is nothing to read into it.
  const click = event as MouseEvent;
  const width = (event.target as HTMLElement).offsetWidth;
  const forward = !width || click.offsetX >= width / 2;
  if (turnBy(lightbox, forward ? 1 : -1)) event.stopPropagation();
}

/**
 * How much wheel travel turns one screen.
 *
 * A mouse's own notch is about a hundred pixels, so a notch is a page and no more.
 * The number is what makes a *trackpad* usable: it sends a burst of small events for
 * one flick, and a page turn per event would cross a book in a flick.
 */
export const WHEEL_TURN = 100;

/** How long the wheel is still before what it has travelled is forgotten */
export const WHEEL_REST_MS = 250;

// Published where they are declared: an assignment up with the other publications
// would read them in their own dead zone.
// The wheel's own arithmetic, published for the readers of it that are not this file: the
// tests, which have no wheel to roll, and the panel, which shows what each chord is bound to
// rather than what is stored in the settings.

/** What the wheel has travelled since the last screen it turned */
/** The timer that forgets it once the wheel has stopped */

/**
 * The wheel: a page — or, with **ctrl** held, closer and further away.
 *
 * The three chords and what they do are **the reader's to set** — three choices in the
 * options panel, one per chord, each of them one of three actions or off. What is left here
 * is the doing: which chord an event is, what that chord is bound to, and what that binding
 * *means* in the mode the reader is in, which is the one part of it that is not a matter of
 * taste. All three of those questions are asked of wheel.ts, which is where the answers are
 * written down and tested on their own.
 *
 * Untouched, this is not Stash's arrangement, and deliberately. Its `scrollMode` default is
 * Zoom, so its wheel zooms and its shifted wheel scrolls; here the wheel turns a page, which
 * is what a hand on a wheel in front of a book means, and **ctrl+wheel** is what zooms —
 * which is also where a browser puts its own zoom, so the chord is taken rather than passed
 * on. Shift keeps Stash's own meaning for it: up and down the page, for looking at a tall
 * one without turning away from it.
 *
 * A wheel is not one event per notch. What it has travelled is added up and a screen
 * is turned per WHEEL_TURN of it, with the remainder kept — a slow drift adds up to
 * a turn of its own otherwise — and forgotten once the wheel has been still for
 * WHEEL_REST_MS.
 *
 * The zoom keeps Stash's numbers and this plugin's centre: about the middle of the
 * screen rather than about the pointer, because the pages are fitted to a box and
 * what a reader means by "closer" is closer in the middle of what they are looking
 * at.
 *
 * The carousel behind these pages is hidden rather than gone, and a hidden element
 * is not a place a wheel event can land — so this is the only wheel in the lightbox,
 * and there is nothing to stop from hearing it.
 */
/**
 * What the reader has this chord bound to.
 *
 * Out of the set for the mode in hand, which is what `settings` *is*: the three sets are kept
 * apart in the settings' own storage, and what a reader of them reads is the one that belongs
 * to the way they are reading. See settings.ts.
 */
export function actionOf(
  gesture: MangaReaderWheelGesture
): MangaReaderWheelAction {
  return reader.settings.wheel[gesture];
}

export function onSpreadWheel(event: Event): void {
  const lightbox = reader.root;
  if (!lightbox || !reader.container) return;

  const wheel = event as WheelEvent;
  const scrolling = reader.settings.readingMode === "scroll";
  const gesture = wheelGesture(wheel);
  const effect = wheelEffect(actionOf(gesture), scrolling);
  const delta = wheelDelta(wheel);

  // The one binding that is not this plugin's to do: in the column, "scroll" is the
  // browser's own, and is handed over by *not* taking the event — its smooth scrolling is
  // better than anything written here would be.
  if (effect === "scroll") return;

  // Everything below has taken the event. Ctrl is why it has to be taken even when the
  // chord has been turned off: that is where a browser puts its own page zoom, and a reader
  // who has unbound it did not ask to zoom the whole interface instead.
  wheel.preventDefault();
  if (effect === "none") return;

  if (effect === "zoom" && scrolling) {
    // Not the machinery the other two modes use, and it cannot be. There the zoom is a
    // transform over pages *fitted* to the screen, with slack in both directions to zoom
    // into; here the page is already as wide as the picture area, so what zooms is the page
    // itself — a transform on a scroll box would leave the scroll range where it was and put
    // the edges of a zoomed page out of reach. See the note on `zoom` in scroll.ts.
    const was = columnZoom();
    const next = zoomedBy(was, delta < 0 ? VIEW_STEP : 1 / VIEW_STEP);
    if (next === was) return;

    // The same path a pinch takes, and for the same reasons: see zoomColumnTo.
    zoomColumnTo(next);
    return;
  }

  if (effect === "zoom") {
    reader.view = zoomed(reader.view, delta < 0 ? VIEW_STEP : 1 / VIEW_STEP);
    applyView();
    redrawChrome();
    return;
  }

  if (effect === "pan") {
    reader.view = panned(
      reader.view,
      0,
      delta < 0 ? -VIEW_PAN_STEP : VIEW_PAN_STEP
    );
    applyView();
    redrawChrome();
    return;
  }

  reader.wheelRun += delta;

  if (reader.wheelRest !== null) window.clearTimeout(reader.wheelRest);
  reader.wheelRest = window.setTimeout(() => {
    reader.wheelRest = null;
    reader.wheelRun = 0;
  }, WHEEL_REST_MS);

  while (Math.abs(reader.wheelRun) >= WHEEL_TURN) {
    const forward = reader.wheelRun > 0;
    reader.wheelRun -= forward ? WHEEL_TURN : -WHEEL_TURN;

    // Nothing that way: keep nothing of what it travelled, or the next notch of the
    // same wheel would turn a page the reader is already on the edge of.
    if (!turnBy(lightbox, forward ? 1 : -1)) {
      reader.wheelRun = 0;
      break;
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
 */
export function onSpreadPress(event: Event): void {
  const press = event as MouseEvent;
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
  if (!isOnPage(event)) {
    reader.pressed = null;
    reader.dragFrom = null;
    reader.held = false;
    return;
  }

  // In the column the press begins a *scroll* the reader makes with the pointer,
  // which is what a drag on a column of pages means: the same movement the wheel
  // makes, on the same scroll box, so the two cannot disagree about where the reader
  // is. Nothing is transformed — a pan is a transform, and this container scrolls.
  if (reader.settings.readingMode === "scroll") {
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
 * Where a drag in the column started, and where the box was scrolled to then.
 *
 * The container's own scroll position, because the drag *is* a scroll: the pointer
 * moves, the box follows, and everything that reads the box — the place in the book,
 * the bar, the header — reads a scroll that happened.
 */

/**
 * Whether the press that has just ended was anything but a click.
 *
 * Read by the click handler, which cannot tell for itself: a press and a release on
 * one element is a click whether or not the pointer went anywhere in between, and
 * whether or not it took a second to do it.
 */

export function onSpreadMove(event: Event): void {
  if (!reader.container) return;

  // The column's drag: the box follows the pointer, which is a scroll like any other
  // — and this is why it needs no guard against the wheel. Both of them move the same
  // scroll position, so neither can be surprised by the other, and the pass that reads
  // it afterwards reads a scroll that happened rather than one this half arranged.
  if (reader.dragFrom) {
    const drag = event as MouseEvent;
    reader.container.scrollLeft =
      reader.dragFrom.left - (drag.clientX - reader.dragFrom.x);
    reader.container.scrollTop =
      reader.dragFrom.top - (drag.clientY - reader.dragFrom.y);

    // Anything at all is a drag, so the release after one is not a click on a page —
    // and in this mode a click does nothing anyway, which is the one place the two
    // modes agree for different reasons.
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

export function onSpreadRelease(event: Event): void {
  document.removeEventListener("mousemove", onSpreadMove);
  document.removeEventListener("mouseup", onSpreadRelease);

  // Stash's other half: a press that lasted is not the tap that turns a page, even
  // if the pointer stayed put. A reader who pressed and thought better of it has
  // asked for nothing.
  const release = event as MouseEvent;
  const from = reader.dragFrom || reader.pressed;
  if (from && release.timeStamp - from.at > VIEW_CLICK_MS) reader.held = true;

  reader.dragFrom = null;
  reader.pressed = null;
}

/**
 * **The pages as a finger reads them.**
 *
 * Pointer events, and only for pointers that are not a mouse: the mouse keeps the
 * handlers it has always had (a click's two halves, a drag that pans the pages in the
 * column), so a desktop reader's input does not go through any of this and the suite's
 * mouse sections keep meaning what they meant. What the browser may do with a touch is
 * decided in the stylesheet — `touch-action: none` over the pages, `pan-y` over the
 * column — because a gesture it claims is a gesture nobody else receives.
 *
 * The gestures, and why each is what it is:
 *
 *   - **tap**, in the outer thirds: back and forward. Thirds rather than the halves a
 *     mouse click uses — a finger has no cursor to aim with, and the middle of the
 *     screen is where a thumb falls, so a tap there is a reader touching the page
 *     rather than asking for the next one.
 *   - **swipe**, forty-eight pixels and mostly horizontal: a page turn, the same one
 *     the arrow key makes. Rightwards is forwards, as the paper book is turned.
 *   - **two fingers**: a pinch, about the point between them — the same zoom the wheel
 *     has, reached the way a hand on glass reaches it.
 *   - **double tap**: the fit and TOUCH_ZOOM, about the place tapped.
 *   - **a drag while zoomed**: a pan, exactly the mouse's.
 *
 * A click follows a tap, always. Every gesture that ends here answers for itself and
 * records that it did, and the click handler swallows the click that follows — one
 * touch, one page. See answeredByTouch.
 */
/** The first finger of this gesture, while it is the only one */
/** Where the last move left the finger, for a pan's deltas */
/** The pinch in hand: the zoom and view it began from, and the point it holds */
/** The last tap lifted, for the double tap's time-and-place test */
/**
 * When the last touch that answered for itself ended, on the events' own clock.
 *
 * The click the browser sends after a touch carries a timestamp from the same clock,
 * so this is what tells it apart from a mouse click that has every right to turn a
 * page. Cleared as it is used, and old enough after half a second.
 */
/** How long after a touch its click may still arrive */
const TOUCH_CLICK_GRACE_MS = 500;

/**
 * A screen point in the pages' own space — from the container's middle, before the
 * transform. What a zoom about a point needs: see zoomedAbout in zoom.ts.
 */
export function localPoint(x: number, y: number): { x: number; y: number } {
  if (!reader.container) return { x: 0, y: 0 };
  const rect = reader.container.getBoundingClientRect();
  const zoom = reader.view.zoom || 1;
  return {
    x: (x - ((rect.left || 0) + (rect.width || 0) / 2) - reader.view.x) / zoom,
    y: (y - ((rect.top || 0) + (rect.height || 0) / 2) - reader.view.y) / zoom,
  };
}

/** The zoom the column should be drawn at, keeping the reader where they were */
export function zoomColumnTo(next: number): void {
  const lightbox = reader.root;
  if (!reader.container || !(next > 0)) return;

  const was = columnZoom();
  if (Math.abs(next - was) < 1e-6) return;

  // Where the reader is *in the column*, read before the pages change size — a read
  // forces the layout, so read after it and this is already the clamped new position
  // rather than the one they were reading at.
  const wasAt = {
    top: reader.container.scrollTop || 0,
    left: reader.container.scrollLeft || 0,
  };

  refitColumn(next);

  // Put back in proportion: a row's height is its width times its own ratio, so a
  // zoom multiplies *every* height by the same factor — the position that keeps the
  // same words under the eyes is the old one times that factor. Snapping to the
  // page's own top instead is a reader in the middle of a long page thrown back to
  // the beginning of it.
  reader.container.scrollTop = wasAt.top * (next / was);
  reader.container.scrollLeft = wasAt.left * (next / was);

  if (lightbox) sync(lightbox);
}

/** One finger down: the start of whatever this gesture turns out to be */
export function onTouchDown(event: Event): void {
  const down = event as PointerEvent;
  if (down.pointerType === "mouse") return;
  if (!wanted() || !reader.root || !reader.container) return;

  reader.touches.set(down.pointerId, {
    x: down.clientX,
    y: down.clientY,
    at: down.timeStamp,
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
      reader.settings.readingMode === "scroll"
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

/** The fingers moved: a pinch, or a pan when the pages are zoomed */
export function onTouchMove(event: Event): void {
  const move = event as PointerEvent;
  if (!reader.touches.has(move.pointerId)) return;

  reader.touches.set(move.pointerId, {
    x: move.clientX,
    y: move.clientY,
    at: move.timeStamp,
  });

  // A pinch is read from the two fingers that are down, whatever the first one did.
  if (reader.pinch && reader.touches.size >= 2) {
    const [a, b] = [...reader.touches.values()];
    const at = pinchPoints(a, b);
    const zoom = pinched(
      reader.pinch.startZoom,
      reader.pinch.startDistance,
      at.distance
    );
    if (zoom === reader.pinch.startZoom) return;

    if (reader.settings.readingMode === "scroll") {
      zoomColumnTo(zoom);
      reader.pinch.startZoom = zoom;
      return;
    }

    reader.view = zoomedAbout(reader.pinch.view, zoom, reader.pinch.anchor);
    reader.pinch.view = reader.view;
    reader.pinch.startZoom = zoom;
    reader.pinch.startDistance = at.distance;
    applyView();
    return;
  }

  if (!reader.touchDown || reader.touchDown.multi) return;

  const from = reader.touchPan || reader.touchDown;
  const dx = move.clientX - from.x;
  const dy = move.clientY - from.y;
  reader.touchPan = { x: move.clientX, y: move.clientY };

  // The column's one-finger gesture is the browser's own scrolling: nothing here.
  if (reader.settings.readingMode === "scroll" || !isZoomed(reader.view))
    return;

  reader.view = panned(reader.view, dx, dy);
  applyView();
}

/** The last finger lifted, or was cancelled: what the gesture was is decided here */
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

  document.removeEventListener("pointermove", onTouchMove);
  document.removeEventListener("pointerup", onTouchUp);
  document.removeEventListener("pointercancel", onTouchUp);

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
    const tap = { x: up.clientX, y: up.clientY, at: up.timeStamp };
    if (isDoubleTap(reader.lastTap, tap)) {
      reader.lastTap = null;
      toggleZoomAt(lightbox, tap.x, tap.y);
      return;
    }

    reader.lastTap = tap;
    tapAt(lightbox, tap.x);
    return;
  }

  reader.lastTap = null;
  if (gesture !== "forward" && gesture !== "back") return;

  // A drag on a zoomed screen is a pan, and a pan does not turn pages. The column is
  // not asked: its swipe is the page turn it always was, and it has no pan.
  if (reader.settings.readingMode !== "scroll" && isZoomed(reader.view)) return;

  turnBy(lightbox, gesture === "forward" ? 1 : -1);
}

/** A tap on a third of the screen: one page, or nothing in the middle */
export function tapAt(lightbox: Element, x: number): void {
  if (!reader.container) return;

  // A page in the column is not something to turn, exactly as a mouse click there is
  // not: there is only more of the same column on either side of it.
  if (reader.settings.readingMode === "scroll") return;

  const rect = reader.container.getBoundingClientRect();
  const zone = tapZone(x, rect.left || 0, rect.width || 0);
  if (!zone) return;

  turnBy(lightbox, zone);
}

/** A double tap: the fit and TOUCH_ZOOM, about the place tapped */
export function toggleZoomAt(lightbox: Element, x: number, y: number): void {
  if (reader.settings.readingMode === "scroll") {
    zoomColumnTo(columnZoom() === 1 ? TOUCH_ZOOM : 1);
    return;
  }

  reader.view = isZoomed(reader.view)
    ? fitView()
    : zoomedAbout(fitView(), TOUCH_ZOOM, localPoint(x, y));
  applyView();
  redrawChrome();
  void lightbox;
}

/** Whether the click in hand is the one a touch already answered for */
export function answeredByTouch(event: Event): boolean {
  if (reader.touchAnsweredAt === 0) return false;

  const within =
    event.timeStamp - reader.touchAnsweredAt < TOUCH_CLICK_GRACE_MS;
  if (within) reader.touchAnsweredAt = 0;
  return within;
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
 * and what the `overflow` rule in mangaReader.css prevents here.
 */
