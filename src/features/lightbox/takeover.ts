/**
 * The reader: putting two pages where the lightbox keeps one.
 *
 * HOW THIS WORKS, AND WHY IT IS LIKE THIS. Stash's lightbox cannot be patched —
 * `LightboxComponent` is a plain `React.FC`, with no `PatchComponent` wrapper — so
 * there is no supported way to change what it draws. What this file does instead:
 *
 *   1. watches the document for a lightbox appearing, with a `MutationObserver`;
 *   2. puts a container of its own **beside** Stash's carousel, never in place of
 *      it, so React is free to re-render its own subtree without ours going with
 *      it — and the carousel keeps existing, hidden, because it is the thing that
 *      holds the lightbox's idea of where it is;
 *   3. hides Stash's own header and carousel with classes — see `claim`, which does
 *      it the moment the lightbox is known to be one of this gallery's rather than
 *      when there is something to draw, so a reader never watches the wrong pages be
 *      replaced — and puts a container of its own beside the carousel and lays the
 *      pages out in it;
 *   4. keeps its **own idea of where the reader is** — a page, `place` — and never
 *      moves Stash's carousel. Stash's own two ways of turning move one *page* where
 *      a screen is one or two of them, and it drops a press that arrives while the
 *      last one is still swapping; so the three ways a reader has of asking for a
 *      turn all end in `turnBy`, which is arithmetic on `place`.
 *
 * WHAT IT IS RESPONSIBLE FOR, which is a lot for one file — the reason this list is
 * here is that the next thing added should be weighed against it: the pass over the
 * document and the gallery read behind it; the container and the screens drawn in it;
 * the gestures on those pages (a click that turns, a wheel that turns, a drag that
 * pans); the chapters — their menu in the header, and the tab on the gallery's own
 * page; the progress bar; the header; the footer's own name for the page; and the
 * route, which closes the lightbox when it changes underneath one. If any of it is
 * ever lifted out, the candidates are the gestures and the position — which are also
 * the two with the most interaction between them, and the source of nearly every bug
 * this half has had. See the note on state in progress.ts.
 *
 * The approach follows kokkengMangaViewer (github.com/kokkeng1/stash_plugin_custom),
 * which does the same thing for a scrolling view. Its lesson worth repeating is
 * that this is a *degradable* feature: everything that reads Stash's markup returns
 * null rather than guessing, and a null turns the mode off and says so. The worst
 * case is a reader who has to press a switch again, never a blank screen.
 */
// The field plumbing both halves share: this one reads the same custom fields the
// tools half writes, under the same names, through the same helpers.
import { LOCALE_CHANGED_EVENT } from "@/i18n";
import { reader } from "./takeover-state";
import {
  deactivate,
  measureAgain,
  REVEAL_BUDGET_MS,
  sync,
  type LocationEvent,
} from "./takeover-render";
export { readingPageIdNow } from "./takeover-render";
import { noteClickedCard, onKeyDown, prefetchImage } from "./takeover-input";
import { step } from "./takeover-gallery";
import { requirePluginApi } from "@/core/plugin-api";
import { bridged, installBridge } from "./stash/bridge";
import { wheelDelta, wheelEffect, wheelGesture } from "./input/wheel";
import {
  PROGRESS_HOLD_MS,
  PROGRESS_IDLE_MAX_MS,
  PROGRESS_IDLE_MS,
  PROGRESS_NEVER,
  PROGRESS_SCRUB_MS,
  fractionOfPage,
  pageAtFraction,
  progressNodes,
} from "./chrome/progress";
import { readSettings } from "./settings";
import { settings as pluginSettings } from "@/core/settings";
import { watchStore, watchReaderSettings } from "@/core/store-bridge";
import { pressEscape } from "./stash/stash-lightbox";
import {
  VIEW_CLICK_MS,
  VIEW_MAX_ZOOM,
  VIEW_MIN_ZOOM,
  VIEW_STEP,
  centred,
  fitView,
  isZoomed,
  panned,
  zoomed,
} from "./layout/zoom";

/** A screen of one page, which the stylesheet lays out differently */
export const CLASS_SINGLE = "is-single";
/** On the pages while they are zoomed: the one thing about a zoom the CSS can see */
export const CLASS_ZOOMED = "is-zoomed";

/** Class on Stash's lightbox while this plugin is drawing inside it */
export const CLASS_ACTIVE = "manga-reader-active";
/** This plugin's own container, and the pages in it */
export const CLASS_SPREAD = "manga-reader-spread";
export const CLASS_PAGE = "manga-reader-page";
/**
 * On the lightbox while this plugin has taken it over: its carousel, its header and
 * its footer are hidden by the stylesheet, and the pages and the header in their place
 * are this plugin's.
 */
export const CLASS_TAKEOVER = "manga-reader-takeover";

/**
 * How many times the container may be put back before the plugin gives up.
 *
 * React owns the element this container sits in, so it can be removed at any
 * moment — the observer puts it back. A container that keeps vanishing is a
 * disagreement with Stash's rendering that re-inserting will not settle, and
 * fighting it in a loop would be worse than not drawing: off, with a line in the
 * console, is the honest ending.
 */
export const MAX_REINSERTS = 8;

/** The lightbox being worked in, and this plugin's container inside it */

/**
 * Where the pages are drawn: fitted, moved, and at what scale.
 *
 * The pan is per screen and the zoom is not — see `centred`, which is what a turn
 * does to this. Reset when the lightbox closes, because the next gallery is not this
 * one and opening it at the last one's zoom would be a surprise.
 */

/**
 * The galleries whose pages are in hand, by id.
 *
 * Kept because the same gallery is opened and closed repeatedly — reading a few
 * pages, going back to the thumbnails, opening it again — and the page list is the
 * same answer every time. Bounded, because a session can touch a great many
 * galleries and this is a convenience, not a store.
 */

/** The gallery being read, and the screen being drawn from it */

/**
 * The gallery a lightbox belongs to, when the path could not say — see galleryOf.
 *
 * Held because the answer cannot change while one lightbox is open, and because
 * finding it walks the page: `wanted()` runs on every key press and `step()` on
 * every DOM change, and neither should pay for that twice.
 */

/**
 * The gallery the last click was inside, or null.
 *
 * Read from the clicked element's own ancestors rather than from anything matched
 * by URL, which is the whole point: the page's thumbnails may have had their `src`
 * swapped for lazy-loading placeholders — the user's console said exactly that —
 * so an `img[src*=…]` lookup can miss the very image that was clicked. The element
 * the click landed on is in hand and in the document, so its card, and the gallery
 * the card links to, need no matching at all.
 *
 * It is what makes the takeover synchronous on a page where the path cannot answer,
 * and so what keeps Stash's own lightbox from being drawn for a frame first: this
 * half takes a lightbox over in the same `step` that sees it.
 */

/**
 * Which answer about a lightbox's gallery was the one in force — see galleryOf.
 *
 * **The order a lightbox shows its pages in depends on where it was opened from, and
 * the address bar only describes one list.** On the galleries list it describes the
 * *galleries*: the preview lightbox a card opens belongs to a gallery and is fetched
 * by Stash in path order whatever the list is sorted by (`useGalleriesLightbox` asks
 * for `sort: "path"` outright). Everywhere else the lightbox holds the list that is
 * under it — a gallery page's Images tab, the Images list — and the address bar is
 * that list's sort. So the place the id came from is kept with it, and loadGallery
 * asks for the order Stash itself would. See lightboxOrder for the guess this
 * replaces, and orderAgrees for the check that still stands behind it.
 */

/**
 * Every image whose galleries have been asked about, and what came back.
 *
 * Kept across lightboxes, not per lightbox: the answer cannot change while a page
 * is up, and it is what makes the *second* visit to an image — or a click that was
 * preceded by a `pointerdown` far enough ahead — synchronous. See askAboutImage.
 */

/**
 * Which draw the screen on the way in belongs to.
 *
 * A screen can be waiting for its images while the reader turns again, and the
 * older draw's reveal must not land on top of the newer one — see draw. A counter
 * rather than a flag, because the older draw has no way to know what replaced it.
 */

/**
 * The screen whose images are still on their way, or -1 for none.
 *
 * `shownAt` says which screen the reader has asked for; whether it is *up* used to
 * be answered by asking the container how many children it had, and that stopped
 * being the same question once a screen began to be built off-screen and shown in
 * one step — during the wait the container is empty while the screen is already
 * under way. Read as "nothing has been drawn", every DOM change redrew the same
 * screen, and each redraw reset the wait it was in: a turn that produced a handful
 * of mutations (Stash's carousel swapping, its counter being rewritten) could go on
 * resetting the wait it needed to finish. The two questions are now two variables.
 */

/**
 * The lightbox whose clicks this plugin is listening to, if any. See watchClicks.
 */

/**
 * The gallery whose pages are on their way, if any.
 *
 * `loadGallery` is called from every pass over the document, and the answer takes
 * a round trip — during which any DOM change runs another pass, finds no gallery
 * in hand, and asks again. One fetch per opening is what it should be, so the
 * gallery being fetched is remembered and a second ask for it is dropped.
 *
 * **The lightbox is part of the record, not just the gallery.** A lightbox closed
 * while its read is in flight and reopened for the same gallery would otherwise
 * take the first read for its own, then watch that answer discard itself because
 * it belongs to the old element — leaving a claimed lightbox with nothing in it.
 * Both the id and the element have to match for an answer to be this opening's.
 */

/**
 * The gallery whose image count is being asked for, if any.
 *
 * A cached page list can outlive the gallery it describes — an image added or
 * deleted elsewhere has no event of ours — so every opening of a cached gallery
 * asks the count. One question at a time: passes over the document are frequent,
 * and a second ask for the same gallery while the first is out would be the same
 * answer at twice the price.
 */

/**
 * Which re-read of a gallery's pages the answer belongs to.
 *
 * A lightbox can be closed and opened again while a re-read is still in flight,
 * and the older answer must not be written over the newer one. See refresh.
 */

/**
 * The lightbox the chapters were last handed to, and the gallery they were.
 *
 * A handover belongs to a lightbox: Stash builds a new one every time it is opened,
 * with no chapters of its own, so the gallery being read already is not a reason to
 * skip it. It is a reason to skip it *twice* for the same one, which is what this
 * remembers.
 */

/**
 * Where the reader is, in the pages of the gallery it is reading.
 *
 * This plugin's own, and that is the point of taking the lightbox over: Stash's own
 * idea of which image it is on stays under a carousel and a header this plugin hides,
 * and nothing here consults it after the first moment. A turn is arithmetic on this,
 * not a keystroke aimed at somebody else's index — which is what the errand machinery
 * (press, wait for the header to land, press again, give up after three tries) was
 * for, and it is gone with it.
 *
 * -1 until the gallery is read and the lightbox has said which image it is showing.
 */

/**
 * One pass over the document: is there a lightbox, and is it where it should be?
 *
 * Cheap by construction — a `querySelector` and a string compare in the common
 * case, since this runs on every DOM change in the page. Everything expensive
 * happens once per gallery, in `loadGallery`.
 */
/** Draws whatever screen the lightbox is currently in */
function onLocation(event: unknown): void {
  const path = (event as LocationEvent)?.detail?.data?.location?.pathname;
  if (typeof path !== "string") return;

  const moved = reader.seenPath !== null && path !== reader.seenPath;
  reader.seenPath = path;

  // A card click answers about the page it was on. A page the reader has left is
  // not a page whose card opened the next lightbox.
  if (moved) reader.clickedGalleryId = null;

  if (moved && reader.root) pressEscape();
}

/**
 * Starts watching. Called once, when the script loads.
 *
 * An observer on the whole document rather than a listener on the lightbox,
 * because the lightbox is created and destroyed by Stash and there is no moment to
 * attach to. `subtree` because everything interesting happens below the body, and
 * the handler is cheap enough to run on every batch — see `step`.
 */
export function install(): void {
  if (!document.body) {
    document.addEventListener("DOMContentLoaded", install);
    return;
  }

  const observer = new MutationObserver(() => {
    try {
      step();
    } catch (e) {
      // An observer callback that throws is an observer that never runs again,
      // which would take the reader off the page silently. Report, and put the
      // lightbox back the way it was: whatever is wrong, the reader can still read.
      console.error(
        "[mangaReader] the reader failed and has been turned off:",
        e
      );
      deactivate();
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("keydown", onKeyDown, true);
  // Passive and in the capture phase: this only records where the click landed, and
  // it must not be able to change what the page does with the click — a card's cover
  // is a link, and this listener has no business in front of its navigation.
  document.addEventListener("click", noteClickedCard, true);
  // Before the click, so the answer to "which gallery is this image in" is usually
  // in hand by the time the lightbox it opens appears. See prefetchImage.
  document.addEventListener("pointerdown", prefetchImage, true);

  // Two changes that move everything the reader draws in and leave the document
  // exactly as it was: a window resized, and the lightbox filling the screen or
  // giving it back. What the pages are fitted to has changed, so how wide the
  // progress bar is has changed with it — and nothing else here would notice until
  // something else moved. See pictureWidth.
  document.addEventListener("fullscreenchange", measureAgain);
  window.addEventListener("resize", measureAgain);
  window.addEventListener(LOCALE_CHANGED_EVENT, () => {
    try {
      step();
    } catch (e) {
      console.error(
        "[mangaReader] the reader failed to redraw for the new language:",
        e
      );
    }
  });

  // Stash's own router, which tells plugins when the page has changed — see
  // onLocation for what this half does with it. Guarded the way the tools half
  // guards it: a Stash without the event has no route changes to offer.
  const api = requirePluginApi();
  if (api.Event?.addEventListener) {
    api.Event.addEventListener("stash:location", onLocation);
  }

  // Before the first pass, so that a gallery read in the same tick has somewhere
  // to hand its chapters. See handOverChapters.
  installBridge();

  // The store answers a moment after the page loads, and until it does nothing here
  // knows whether a gallery is manga. So the pass that the answer makes possible runs
  // when it arrives, rather than waiting for something else to change the page.
  watchStore(() => step());

  // The settings live with the library now, so they arrive with it — asynchronously,
  // and possibly after a lightbox is already open and reading. What a change to them
  // means for the pages is the same thing it means when they are changed from the
  // lightbox's own menu, and it happens in the same place: the pass, comparing what this
  // gallery was laid out by against what is set now (see pairingKey). So this only has to
  // put the new values in `settings` and ask for a pass.
  watchReaderSettings?.(() => {
    // Nothing on the server is not the same as nothing set. A library that has never been
    // written to answers with null, and re-reading the settings then would be the
    // server's *silence* undoing whatever this session or this browser had chosen — which
    // it did, on every navigation, until this line was here: the notification is the same
    // one the store uses, so it fires for reasons that have nothing to do with settings.
    if (pluginSettings.readerSettingsRaw === null) return;

    reader.settings = readSettings();

    // And this *is* one of the plugin's own settings, read straight off the managing
    // half's state rather than out of the reader's JSON: turning reading off has to hand
    // the lightbox back where it stands, and stopping drawing over it is not enough —
    // the chrome and the container are this half's and have to be taken away by it.
    if (!pluginSettings.readerTakeover) {
      if (reader.root) deactivate();
      return;
    }

    if (reader.root) sync(reader.root);
  });

  // The switch is a setting, not a mode: nothing is drawn until the reader turns it
  // on, but the observer has to be running for the switch to be there at all.
  step();
}

export {
  REVEAL_BUDGET_MS,
  bridged,
  fitView,
  centred,
  zoomed,
  panned,
  isZoomed,
  VIEW_MIN_ZOOM,
  VIEW_MAX_ZOOM,
  VIEW_STEP,
  VIEW_CLICK_MS,
  fractionOfPage,
  pageAtFraction,
  progressNodes,
  PROGRESS_SCRUB_MS,
  PROGRESS_IDLE_MS,
  PROGRESS_IDLE_MAX_MS,
  PROGRESS_HOLD_MS,
  PROGRESS_NEVER,
  wheelGesture,
  wheelDelta,
  wheelEffect,
};
