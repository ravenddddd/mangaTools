/**
 * The reader: putting two pages where the lightbox keeps one.
 *
 * HOW THIS WORKS, AND WHY IT IS LIKE THIS. Stash's lightbox cannot be patched —
 * `LightboxComponent` is a plain `React.FC`, with no `PatchComponent` wrapper — so
 * there is no supported way to change what it draws. What this half does instead:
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
 * WHAT IT IS RESPONSIBLE FOR. This file is the entry point: it installs the
 * observer and the listeners, owns the route handler that closes the lightbox, and
 * keeps the class names the stylesheet names. The pass over the document and the
 * gallery reads live in `takeover-gallery.ts`; drawing, chrome, the stage and
 * measurement in `takeover-render.ts`; gestures in `takeover-input.ts`; the shared
 * mutable state in `takeover-state.ts`; the header, options panel and progress bar
 * in `chrome/`; and the chapters tab on the gallery's own page in
 * `features/chapters/chapters-tab.tsx`.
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
export { CLASS_PAGE } from "./stage";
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
