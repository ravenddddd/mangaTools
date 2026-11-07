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
import { requirePluginApi } from "../core/plugin-api";
// Imported for what it publishes on the reader's namespace, not for anything it
// exports: the chapter import has no caller in this half — the settings panel asks
// the reader half for it through `window.MangaReader` — and a module nothing
// imports is a module whose body never runs.
import "../chapters/chapters-import";
// The same, for the other half of the chapter work: the editor's write is called from
// chapters-tab.ts and this half's own cached copy is updated by what it announces.
import "../chapters/chapters-edit";
import { watchChapters } from "../chapters/chapters-edit";
import { NS } from "../core/fields";
import { bridged, installBridge, takeOver } from "./stash/bridge";
import { ensureChrome, forgetOpenMenu, removeChrome } from "./chrome/chrome";
import { syncChaptersTab } from "../chapters/chapters-tab";
import { syncFooter } from "./chrome/footer";
import { wheelDelta, wheelEffect, wheelGesture } from "./input/wheel";
import {
  PROGRESS_HOLD_MS,
  PROGRESS_IDLE_MAX_MS,
  PROGRESS_IDLE_MS,
  PROGRESS_NEVER,
  PROGRESS_SCRUB_MS,
  barReserve,
  ensureProgress,
  fractionOfPage,
  pageAtFraction,
  progressNodes,
  removeProgress,
} from "./chrome/progress";
import {
  type MangaReaderChapter,
  chapterAt,
  chaptersFromStash,
  placeChapters,
  readChapters,
  toFileChapters,
} from "../chapters/chapters";
import {
  type GalleryFileScope,
  fetchGalleryFileCount,
} from "../core/gallery-files";
import { NR, type MangaReaderOrder } from "./namespace";
import type {
  MangaReaderGallery,
  MangaReaderSettings,
  MangaReaderWheelAction,
  MangaReaderWheelGesture,
} from "./namespace";
import { FADE_MS, readSettings, writeSettings } from "./settings";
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
  zoomedBy,
} from "./layout/scroll";
import type { MangaReaderPage, MangaReaderScreen } from "./layout/spreads";
import { layout, pageUrl, screenAt, stepsToAdjacent } from "./layout/spreads";
import {
  CLASS_NAVBUTTON,
  SELECTOR_DISPLAY,
  SELECTOR_LIGHTBOX,
  type GalleryAnswer,
  carouselImage,
  carouselSlides,
  fetchGallery,
  fetchImageCount,
  lightboxIsLoading,
  galleryIdFromPath,
  galleryIdOfImage,
  inFullscreen,
  lightboxOrder,
  pressEscape,
} from "./stash/stash-lightbox";
import {
  VIEW_CLICK_MS,
  VIEW_MAX_ZOOM,
  VIEW_MIN_ZOOM,
  VIEW_PAN_STEP,
  VIEW_STEP,
  type MangaReaderView,
  centred,
  fitView,
  isZoomed,
  panned,
  zoomed,
  zoomedAbout,
} from "./layout/zoom";
import {
  TOUCH_ZOOM,
  type MangaReaderTap,
  isDoubleTap,
  pinchPoints,
  pinched,
  tapZone,
  touchGesture,
} from "./input/touch";

/**
 * The three switches' words, in the interface's language.
 *
 * The ids are this half's own, so the union is what keeps a typo from rendering
 * an id: the catalog lookup itself takes any string and falls back to the id
 * when it finds nothing, which is the right behaviour for a message that is
 * missing and the wrong one for a name that was never spelled right.
 */

/** A screen of one page, which the stylesheet lays out differently */
const CLASS_SINGLE = "is-single";
/** On the pages while they are zoomed: the one thing about a zoom the CSS can see */
const CLASS_ZOOMED = "is-zoomed";

/** Class on Stash's lightbox while this plugin is drawing inside it */
const CLASS_ACTIVE = "manga-reader-active";
/** This plugin's own container, and the pages in it */
const CLASS_SPREAD = "manga-reader-spread";
const CLASS_PAGE = "manga-reader-page";
/**
 * On the lightbox while this plugin has taken it over: its carousel, its header and
 * its footer are hidden by the stylesheet, and the pages and the header in their place
 * are this plugin's.
 */
const CLASS_TAKEOVER = "manga-reader-takeover";

/**
 * How many times the container may be put back before the plugin gives up.
 *
 * React owns the element this container sits in, so it can be removed at any
 * moment — the observer puts it back. A container that keeps vanishing is a
 * disagreement with Stash's rendering that re-inserting will not settle, and
 * fighting it in a loop would be worse than not drawing: off, with a line in the
 * console, is the honest ending.
 */
const MAX_REINSERTS = 8;

/** How many galleries' page lists are kept. See loadGallery. */
const CACHE_LIMIT = 8;

let settings: MangaReaderSettings = readSettings();

/** The lightbox being worked in, and this plugin's container inside it */
let root: Element | null = null;
let container: HTMLElement | null = null;

/**
 * Where the pages are drawn: fitted, moved, and at what scale.
 *
 * The pan is per screen and the zoom is not — see `centred`, which is what a turn
 * does to this. Reset when the lightbox closes, because the next gallery is not this
 * one and opening it at the last one's zoom would be a surprise.
 */
let view: MangaReaderView = fitView();

/**
 * The galleries whose pages are in hand, by id.
 *
 * Kept because the same gallery is opened and closed repeatedly — reading a few
 * pages, going back to the thumbnails, opening it again — and the page list is the
 * same answer every time. Bounded, because a session can touch a great many
 * galleries and this is a convenience, not a store.
 */
const loaded: Map<string, MangaReaderGallery> = new Map();

/** The gallery being read, and the screen being drawn from it */
let galleryId: string | null = null;

/**
 * The gallery a lightbox belongs to, when the path could not say — see galleryOf.
 *
 * Held because the answer cannot change while one lightbox is open, and because
 * finding it walks the page: `wanted()` runs on every key press and `step()` on
 * every DOM change, and neither should pay for that twice.
 */
let pageGalleryId: string | null = null;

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
let clickedGalleryId: string | null = null;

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
let gallerySource: "path" | "card" | "image" | null = null;

/**
 * Every image whose galleries have been asked about, and what came back.
 *
 * Kept across lightboxes, not per lightbox: the answer cannot change while a page
 * is up, and it is what makes the *second* visit to an image — or a click that was
 * preceded by a `pointerdown` far enough ahead — synchronous. See askAboutImage.
 */
const askedAboutImage: { [imageId: string]: boolean } = {};
const galleriesOfImage: { [imageId: string]: string | null } = {};

let shownAt = -1;

/**
 * Which draw the screen on the way in belongs to.
 *
 * A screen can be waiting for its images while the reader turns again, and the
 * older draw's reveal must not land on top of the newer one — see draw. A counter
 * rather than a flag, because the older draw has no way to know what replaced it.
 */
let drawGeneration = 0;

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
let awaiting = -1;

let reinsers = 0;
let language: string | null = null;
let logged = false;

/**
 * The lightbox whose clicks this plugin is listening to, if any. See watchClicks.
 */
let clickRoot: Element | null = null;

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
let pending: { id: string; lightbox: Element } | null = null;

/**
 * The gallery whose image count is being asked for, if any.
 *
 * A cached page list can outlive the gallery it describes — an image added or
 * deleted elsewhere has no event of ours — so every opening of a cached gallery
 * asks the count. One question at a time: passes over the document are frequent,
 * and a second ask for the same gallery while the first is out would be the same
 * answer at twice the price.
 */
let counting: string | null = null;

/**
 * Which re-read of a gallery's pages the answer belongs to.
 *
 * A lightbox can be closed and opened again while a re-read is still in flight,
 * and the older answer must not be written over the newer one. See refresh.
 */
let refreshing = 0;

/**
 * The lightbox the chapters were last handed to, and the gallery they were.
 *
 * A handover belongs to a lightbox: Stash builds a new one every time it is opened,
 * with no chapters of its own, so the gallery being read already is not a reason to
 * skip it. It is a reason to skip it *twice* for the same one, which is what this
 * remembers.
 */
let handedFor: { lightbox: Element; gallery: string } | null = null;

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
let place = -1;

// ── The loop ───────────────────────────────────────────────────────

/**
 * One pass over the document: is there a lightbox, and is it where it should be?
 *
 * Cheap by construction — a `querySelector` and a string compare in the common
 * case, since this runs on every DOM change in the page. Everything expensive
 * happens once per gallery, in `loadGallery`.
 */
/**
 * The gallery a lightbox belongs to, or null when nothing says yet.
 *
 * The path answers it on a gallery's own page. On a scene's, a performer's or a
 * tag's page it cannot — the path names the entity, and the lightbox opened from
 * that page's gallery tab belongs to one of *its* galleries — so the plugin asks
 * the server which galleries the image on screen is in (see galleryIdOfImage).
 *
 * Asked rather than read out of the page, and that is a correction: the page's
 * markup was tried first and does not hold on a real one. See the note there.
 *
 * Null is "not yet" as much as "no": the carousel is unreadable for a moment after
 * a lightbox opens, and the answer to the query arrives later still. The observer
 * calls back on the next change, and the resolve below calls back itself.
 */
function galleryOf(lightbox: Element): string | null {
  const fromPath = galleryIdFromPath(window.location.pathname);
  if (fromPath) {
    gallerySource = "path";
    return fromPath;
  }
  if (pageGalleryId) return pageGalleryId;

  // What the click that opened this lightbox was inside, when it was inside a
  // gallery's card — synchronous, so the takeover happens in this same `step` and
  // Stash's own lightbox is never drawn. See noteClickedCard.
  if (clickedGalleryId) {
    // **One shot.** This answers for the lightbox the click opened, and only that
    // one: left set, it would decide the gallery of every later lightbox on the
    // page — including one opened from a bare image on a page the path cannot
    // place, where it would pin the reader to a gallery the click had nothing to
    // do with, fail to read, and leave the takeover off. `noteClickedCard` also
    // clears it on any click that is not inside a card.
    const clicked = clickedGalleryId;
    clickedGalleryId = null;
    pageGalleryId = clicked;
    // The one answer whose lightbox is *not* the list under it: a gallery's card
    // preview is the gallery, fetched in path order. See gallerySource.
    gallerySource = "card";
    return pageGalleryId;
  }

  const image = carouselImage(lightbox);
  if (!image) return null;

  // Answered already — by the prefetch, or by an earlier lightbox on this image —
  // which is the case that makes the takeover happen in this same `step`.
  if (image.id in galleriesOfImage) {
    pageGalleryId = galleriesOfImage[image.id];
    gallerySource = "image";
    return pageGalleryId;
  }

  askAboutImage(image.id, () => {
    // **The answer is for the lightbox that asked.** It can land after that one is
    // closed and another is open, and `pageGalleryId` is module-wide: applying it
    // then would pin the new lightbox to this one's gallery, and because
    // `galleryOf` checks `pageGalleryId` first, it would never ask about its own
    // image. The cached answer is still kept per image, so the next lightbox on
    // this image gets it synchronously.
    if (root !== lightbox) return;

    pageGalleryId = galleriesOfImage[image.id];
    gallerySource = "image";
    // The answer moved what this lightbox is, so everything downstream has to be
    // looked at again — the chapters, the takeover, the drawing.
    if (root) step();
  });

  return pageGalleryId;
}

function step(): void {
  // The gallery page's own Chapters tab, which is a different surface with the same
  // chapters — and is on screen exactly when there is *no* lightbox, so it is
  // watched before the lightbox is looked for. See chapters-tab.ts for what it does
  // and what it will not.
  syncChaptersTab();

  const lightbox = document.querySelector(SELECTOR_LIGHTBOX);

  if (!lightbox) {
    if (root) closeLightbox();
    return;
  }

  if (lightbox !== root) {
    closeLightbox();
    root = lightbox;
    galleryId = null;
    pageGalleryId = null;
    gallerySource = null;
    shownAt = -1;
    place = -1;
    reinsers = 0;
    logged = false;
    handedFor = null;
  }

  const wantedId = galleryOf(lightbox);
  if (!wantedId) return;

  // **Manga first, and nothing of this plugin's anywhere else.** The mark is what
  // says a gallery is this plugin's business, and the store knows it without asking —
  // see markedInStore. An unmarked gallery gets no switch in its lightbox, no
  // chapters in its tab, and nothing drawn over it; a gallery the store has not
  // answered for yet gets nothing either, and is looked at again when it does.
  const marked = NS.markedInStore(wantedId);
  if (marked !== true) {
    if (marked === false) leaveUnmarked(lightbox);
    return;
  }

  // The switch that turns this half off, and it is asked here — before anything at
  // all is done *to* the lightbox, not only before something is drawn in it. Off is
  // Stash's own lightbox, and Stash's own is not a lightbox this plugin claims, asks
  // the server about, or hands chapters to. `claim` is why it cannot wait for
  // `wanted` below: claiming happens the moment the lightbox is known to be one of
  // this gallery's, and a lightbox claimed and then abandoned is one whose own chrome
  // is hidden with nothing of ours in its place.
  if (!NS.readerTakeover) {
    leaveUnmarked(lightbox);
    return;
  }

  // Claimed before anything can be drawn in it.
  //
  // Stash's lightbox opens wearing its own chrome — its own counter, its own idea of
  // which order the pages are in, its own page in the carousel — and what this plugin
  // draws instead waits on a query. So the claiming comes first, the moment the
  // lightbox is known to be one of this gallery's, and the drawing follows when there
  // is something to draw. A lightbox that is empty for the length of a query is an
  // honest one; a flash of pages the reader is not going to be shown is not.
  claim(lightbox);

  // **Nothing is decided while Stash is still fetching.** A lightbox that is loading
  // has no carousel — Stash replaces the display and the header with a spinner — so
  // the question "which order is this lightbox showing" cannot be answered, and a
  // cached list would be taken on trust without the check that makes it trustworthy:
  // the reader would draw whatever order was in hand, which is how a gallery read
  // earlier from a sorted list stayed in that order on a page that shows path. The
  // observer calls back when the spinner is replaced, and that pass decides. See
  // lightboxIsLoading, gallerySource and orderAgrees.
  if (lightboxIsLoading(lightbox)) return;

  // Read whether or not the mode is on: the chapters are what the lightbox is handed
  // once this gallery is in hand, and a reader who never turns the spread view on
  // still wants them. The mode decides what is *drawn*, and nothing else.
  if (galleryId !== wantedId || !loaded.has(wantedId)) {
    loadGallery(wantedId);
    return;
  }

  const gallery = current();
  if (gallery) handOverChapters(lightbox, gallery);

  if (!wanted()) return;

  sync(lightbox);
}

/**
 * Takes the lightbox over before there is anything to put in it.
 *
 * The two classes hide Stash's chrome and its carousel — see the stylesheet — and
 * draw nothing of this plugin's. So the lightbox is empty for as long as the gallery
 * takes to answer, and `deactivate` hands it all back if the answer never comes: the
 * worst case is a reader who waits and then has Stash's own lightbox, not one left
 * with no lightbox at all.
 */
function claim(lightbox: Element): void {
  lightbox.classList.add(CLASS_ACTIVE);
  lightbox.classList.add(CLASS_TAKEOVER);
}

/**
 * Whether the reader should be drawing, as far as can be told without asking.
 *
 * The mode is not part of this any more. It used to be — with the switch off, Stash's
 * own lightbox was left to draw — and taking the lightbox over is what removes the
 * distinction: on a gallery that is manga, this plugin draws, and the switch only says
 * whether a screen is one page or two. A reader who wants none of it unmarks the
 * gallery; that is the gate, and the only one.
 */
function wanted(): boolean {
  // The one switch that turns *this half* off, asked wherever this half is about to do
  // something: reading a gallery is the whole of what it does, and off means Stash's own
  // lightbox, drawn by Stash, with nothing of this half's added to it — while the mark,
  // the fields, the panels and the badges all stay exactly as they were.
  if (!NS.readerTakeover) return false;

  const id = root ? galleryOf(root) : null;
  return root !== null && id !== null && NS.markedInStore(id) === true;
}

/**
 * Takes this plugin's switch back out of a lightbox on a gallery that is not manga.
 *
 * Rare but worth having: the mark can be removed from a gallery whose lightbox is
 * open, and the switch is the one thing of ours that is *added* rather than drawn —
 * a container is taken away by deactivating, and this is the same errand for a menu
 * entry.
 */
function leaveUnmarked(lightbox: Element): void {
  if (container || root !== lightbox) deactivate();
}

/** The pages of the gallery being read, if they are in hand */
function current(): MangaReaderGallery | null {
  return galleryId ? loaded.get(galleryId) || null : null;
}

/**
 * A gallery's pages, cut into screens the way the settings in hand say.
 *
 * One place rather than three. The call sites differ only in which gallery they are
 * laying out, and an option written in one of them and forgotten in another is a
 * gallery that reads differently depending on how it was opened — which is what the
 * offset did while it was a per-gallery value read at load: a gallery opened one way
 * was paired one way and opened another way was paired the other.
 */
function laidOut(pages: MangaReaderPage[]): MangaReaderScreen[] {
  return layout(pages, {
    coverAlone: settings.coverAlone,
    detectSpreads: settings.detectSpreads,
    // The setting is a yes or no; the layout's own word for it is a page count.
    offset: settings.offset ? 1 : 0,
    double: settings.readingMode === "double",
  });
}

/**
 * What a gallery's screens were laid out by, as one string.
 *
 * Everything `laidOut` reads, in one value, so that "is this gallery cut the way the
 * settings say" is a comparison rather than a list of flags to keep in step — and so
 * that a setting added to the layout changes the answer without anyone remembering to
 * come back here.
 */
function pairingKey(): string {
  return [
    settings.readingMode,
    settings.coverAlone,
    settings.detectSpreads,
    settings.offset,
  ].join("|");
}

/** Asks Stash for the gallery's pages, unless they are already in hand */
function loadGallery(id: string): void {
  const forLightbox = root;
  const already = loaded.get(id);
  // **A cached list is only good in the order the lightbox is showing.** It was
  // read for one list — one sort, one page of a gallery somebody opened from
  // somewhere else — and the same gallery opened from another list is another
  // order, drawn from the same pages. Checking it here is also what keeps a list
  // that was read wrongly once from staying wrong for the whole session: this is
  // the only place a cached gallery is taken out again.
  if (already && (!forLightbox || orderAgrees(already, forLightbox))) {
    galleryId = id;
    shownAt = -1;
    step();

    // The list in hand may be older than the gallery it describes: a page list is
    // kept for the session, and deleting or adding an image announces itself to
    // nobody here. Ask the count — the cheapest question that notices — and read
    // the pages again only if it has moved. See revalidate.
    revalidate(id);
    return;
  }

  if (already) loaded.delete(id);

  if (!forLightbox) return;
  // One read per opening: a second pass over the same lightbox drops the ask. A
  // *different* lightbox asking for the same gallery is a new opening — its read
  // must start even while the old one is still out.
  if (pending?.id === id && pending.lightbox === forLightbox) return;
  pending = { id, lightbox: forLightbox };

  // **The order Stash itself would ask for, which depends on where the lightbox came
  // from.** A gallery card's preview belongs to the gallery and is path whatever the
  // galleries list is sorted by — Stash's own `useGalleriesLightbox` asks for
  // `sort: "path"` outright, and the address bar there describes the galleries, not
  // the images. Every other entry point holds the list under it, and the address bar
  // is that list's sort. Read here rather than remembered: opening another gallery,
  // or the same one after changing the list's sort, is a different order. See
  // gallerySource, and lightboxOrder, whose answer orderAgrees still checks.
  const order: MangaReaderOrder =
    gallerySource === "card"
      ? { sort: "path", direction: "ASC" }
      : lightboxOrder(window.location.search);
  loadPages(id, order, forLightbox)
    .then(({ answer, order }) => {
      // Another opening was asked for while this was in flight: its answer is the
      // one that matters, and this one must not be drawn over it. Matching the
      // lightbox as well as the gallery is what keeps an old answer from consuming
      // — and so silencing — a new read for the same gallery.
      if (!pending || pending.id !== id || pending.lightbox !== forLightbox) {
        return;
      }
      pending = null;

      // The lightbox can have been closed — or another opened — while that was in
      // flight, and an answer for the previous one must not be drawn over this one.
      if (root !== forLightbox) return;

      const gallery = galleryFrom(id, answer, order);
      remember(id, gallery);

      language = answer.language;
      galleryId = id;
      shownAt = -1;
      place = -1;
      step();
    })
    .catch((e) => {
      if (pending && pending.id === id && pending.lightbox === forLightbox) {
        pending = null;
      }
      // A failure for a lightbox that is gone must not turn the new one off.
      if (root !== forLightbox) return;
      console.error(
        "[mangaReader] could not read this gallery's pages, turning the spread " +
          "view off:",
        e
      );
      deactivate();
    });
}

/**
 * The gallery the reader draws from, out of an answer from Stash.
 *
 * One place rather than two: the first read and a re-read (see refresh) have to
 * build exactly the same thing, or one of them would be missing a chapter, a
 * pairing, or the layout the settings in hand ask for.
 */
function galleryFrom(
  id: string,
  answer: GalleryAnswer,
  order: MangaReaderOrder
): MangaReaderGallery {
  return {
    id,
    pages: answer.pages,
    images: answer.images,
    // The order these pages were read in, kept because a re-read has to be in the
    // same one: `refresh` corrects membership, and asking again in whatever the
    // address bar says at that moment would be a different list.
    order,
    pairedWith: pairingKey(),
    screens: laidOut(answer.pages),
    chapters: placeChapters(chaptersOf(answer), answer.pages),
    fileScope: answer.fileScope,
    fileTotal: answer.fileTotal,
  };
}

/**
 * Asks whether a cached gallery still has the pages it was read with.
 *
 * The cache is kept because a gallery is opened and closed repeatedly (see
 * `loaded`), and that is also its fault: deleting or adding an image announces
 * itself to nothing here — the pages are read from Stash, and a change can be made
 * on the details page before the lightbox is opened, or in another tab entirely. So
 * the count is asked again on every opening, and the pages are read again only when
 * it disagrees.
 *
 * A question that could not be answered is silence: the cached list is what the
 * reader would have had without this check at all, and a background check has no
 * business turning a reader off.
 */
function revalidate(id: string): void {
  if (counting === id) return;
  counting = id;

  const cached = loaded.get(id);

  // The question follows the list: physical pages are revalidated by the file
  // count, where the deduped list is revalidated by the image count. A duplicate
  // occurrence added or removed changes the first and not the second.
  const asked = cached?.fileScope
    ? fetchGalleryFileCount(cached.fileScope).then((count) =>
        count === null ? null : { count, was: cached.fileTotal ?? -1 }
      )
    : fetchImageCount(id).then((count) =>
        count === null ? null : { count, was: cached?.pages.length ?? -1 }
      );

  asked
    .then((answer) => {
      if (counting === id) counting = null;
      if (!answer || answer.count === answer.was) return;

      refresh(id);
    })
    .catch(() => {
      if (counting === id) counting = null;
    });
}

/**
 * Reads a cached gallery's pages again, and puts the reader back where it was.
 *
 * The place is kept by **image id**, which is the only identity that survives the
 * two lists — ids are what the chapter field stores, for the same reason. A page
 * that is gone takes its index with it: the reader lands at the position it held,
 * clamped to the new list, which is the page that has taken its place.
 *
 * Only while that gallery's lightbox is still the one on screen. A re-read for a
 * lightbox that has closed would cache a list in whatever order the address bar
 * happened to name, and the next opening would draw it without ever checking that
 * order against the carousel — that check belongs to `loadPages`.
 */
function refresh(id: string): void {
  const forLightbox = root;
  if (!forLightbox || galleryId !== id) return;

  const seq = ++refreshing;

  const old = loaded.get(id);
  if (!old) return;

  // `fetchGallery` rather than `loadPages`: the pairing checks there ask whether
  // the carousel is showing this list, and a page deleted while the reader is on it
  // is exactly an image that is on screen and not in the answer. That question
  // belongs to the first read; a re-read is correcting membership, **in the order
  // this opening already uses** — asking again in whatever the address bar says now
  // would be a different list, drawn under a reader who is halfway through this one.
  const order = old.order;

  fetchGallery(id, order)
    .then((answer) => {
      // A newer re-read, or a lightbox that closed or changed while this one was
      // out: its answer is not this one's to apply.
      if (seq !== refreshing) return;
      if (root !== forLightbox || galleryId !== id) return;

      const was = place;
      const wasId = was >= 0 ? old.pages[was]?.id : undefined;

      remember(id, galleryFrom(id, answer, order));
      language = answer.language;

      if (was >= 0) {
        const at = nextIndex(answer.pages, wasId);
        place = at >= 0 ? at : Math.min(was, answer.pages.length - 1);
      }

      // The same screen index can hold different pages now — the one the reader was
      // on may be gone — so the screen is drawn again even when the place did not
      // change.
      shownAt = -1;
      step();
    })
    .catch((e) => {
      // The pages in hand stand: a re-read that could not answer — a filtered list,
      // or a server that did not — changes nothing the reader can see.
      console.error(
        "[mangaReader] could not re-read this gallery's pages, keeping the ones in hand:",
        e
      );
    });
}

/** Where an image sits in a list of pages, or -1 when it is in none of them */
function nextIndex(pages: MangaReaderPage[], id: string | undefined): number {
  if (!id) return -1;

  for (let i = 0; i < pages.length; i++) {
    if (pages[i].id === id) return i;
  }

  return -1;
}

/**
 * The gallery's pages, in the order the lightbox is actually showing them.
 *
 * The order comes from where the lightbox was opened from — a card's preview is
 * path, everything else is the address bar's sort, see gallerySource — and that is
 * not always right: Stash's gallery page keeps its inner tabs in component state, so
 * switching from the Images tab to the Chapters tab leaves `?sortby=title` in the
 * address bar while the lightbox that tab opens is Stash's own, and always path. So
 * the list that comes back is checked against the lightbox itself: the image on
 * screen **and the slides either side of it** (see orderAgrees). A list that
 * disagrees is thrown away and asked for again in path order, which is what every
 * one of Stash's own gallery lightboxes is in.
 *
 * **Nothing here gives the lightbox up.** The reader is on, so the lightbox is this
 * plugin's: a list that still disagrees is drawn as the best answer there is rather
 * than handing the lightbox back to Stash — a wrong order in a case that could not
 * be reproduced from here is the smaller price, and a reader that silently stops
 * being one is the bigger.
 *
 * A lightbox whose carousel cannot be read is not checked at all: the list stands as
 * fetched, because a reader that cannot verify an assumption is not entitled to
 * decide anything against it either.
 */
async function loadPages(
  id: string,
  order: MangaReaderOrder,
  lightbox: Element
): Promise<{ answer: GalleryAnswer; order: MangaReaderOrder }> {
  const answer = await fetchGallery(id, order);

  // Where the reader is, found by *which image* the lightbox is showing rather than by
  // counting to it: the carousel says what its current image is, and this plugin's
  // pages say where that image is in the list it fetched. No assumption about the
  // order stands between the two — the same image is the same image in any order.
  //
  // A carousel that cannot be read concludes nothing, and the list stands as fetched.
  const shown = carouselImage(lightbox);
  if (!shown) return { answer, order };

  if (!answer.pages.some((page) => (page.imageId || page.id) === shown.id)) {
    throw new Error(
      "[mangaReader] the lightbox is showing image " +
        shown.id +
        ", which is not among the pages this plugin read — the list behind it is " +
        "filtered, so its pages cannot be paired"
    );
  }

  // **Holding the image on screen is not the same as being in its order.** The
  // address bar names a list — the list the reader came from — and that list is not
  // always the one the lightbox is showing: a gallery opened from the galleries
  // list carries that list's sort (a `random_<seed>`, a `date`), which the server
  // will happily apply to *images*, and the lightbox itself is Stash's own and
  // always path. A list that only agrees about the image on screen puts every page
  // after it in the wrong place, which is a reader turning to a page the gallery
  // does not have there.
  if (orderAgrees(answer, lightbox)) return { answer, order };

  // Stash's own gallery lightbox is path — a card's preview, the chapters tab, the
  // header button — so that is the order to ask for when the one chosen is not it.
  const byPath: MangaReaderOrder = { sort: "path", direction: "ASC" };
  if (order.sort === byPath.sort && order.direction === byPath.direction) {
    // Already path and still not what the lightbox is holding: there is no other
    // order left to ask for, so this one is drawn. A lightbox half a list in some
    // order this plugin cannot name is still better served by the reader than by
    // being handed back — see the note above.
    return { answer, order };
  }

  // The second answer is not checked again: it is the last order there is, and the
  // reader draws it whether or not the carousel agrees.
  const again = await fetchGallery(id, byPath);
  return { answer: again, order: byPath };
}

/**
 * Whether a list is the one the carousel is showing, **in order**.
 *
 * The two neighbouring slides are what makes this a question about order rather
 * than about membership: Stash draws the current slide and one either side of it,
 * so a list that has the right images at the wrong places disagrees at one of them.
 *
 * Physical pages are the exception, and not a gap: they are file *occurrences* of
 * images, so the two lists are not index for index the same once an image repeats,
 * and their order is not a guess at all — it is the server's own path order, which
 * is what Stash's lightbox is in too. See gallery-files.ts.
 *
 * A carousel that cannot be read answers yes: the check exists to catch a list the
 * lightbox is not showing, and a reader that cannot tell is not entitled to
 * conclude against the list it has.
 */
function orderAgrees(
  list: { pages: MangaReaderPage[]; fileScope?: GalleryFileScope },
  lightbox: Element
): boolean {
  if (list.fileScope) return true;

  const slides = carouselSlides(lightbox);
  if (!slides) return true;

  return slides.every((slide) => {
    const page = list.pages[slide.at];
    return page !== undefined && (page.imageId || page.id) === slide.id;
  });
}

/** Where the image the lightbox is showing sits in a gallery's pages, or -1 */
function placeOf(gallery: MangaReaderGallery, lightbox: Element): number {
  const shown = carouselImage(lightbox);
  if (!shown) return -1;

  // The handed-over list carries the occurrence in the URL's fragment, so a
  // physical page is found exactly even when its image appears several times.
  if (shown.fileId) {
    for (let i = 0; i < gallery.pages.length; i++) {
      if (gallery.pages[i].id === shown.fileId) return i;
    }
  }

  for (let i = 0; i < gallery.pages.length; i++) {
    // Otherwise the carousel names an image, and the first occurrence of it is
    // where a lightbox opened by Stash lands.
    if ((gallery.pages[i].imageId || gallery.pages[i].id) === shown.id)
      return i;
  }

  return -1;
}

/**
 * A gallery's chapters, from this plugin's own list or from Stash's.
 *
 * Ours when it is there, Stash's when it is not — and *nothing is written* by
 * reading either way. A gallery nobody has imported stays on Stash's numbers for as
 * long as it exists, which is what makes this feature safe to have on a library that
 * has chapters already: opening one changes nothing, and the plugin's own list
 * appears only for a gallery whose chapters somebody has actually imported — see
 * chapters-import.ts for the write and chapters-tab.ts for the button.
 *
 * Stash's numbers count in path order, so they are translated against the ids
 * fetched in that order. When the pages on screen *are* that order — every entry
 * but a sorted list — those ids were not asked for twice; see fetchGallery.
 */
function chaptersOf(answer: GalleryAnswer): MangaReaderChapter[] {
  // **The identity is a property of the pages in hand, not of the setting.** The
  // setting decides whether `fetchGallery` *asks* for file occurrences, and it only
  // does so for a path-ascending list; opened from any other sort, the pages are
  // the deduplicated images. Reading a v2 field as "files" against those would
  // match no page and drop every chapter — and because `readChapters` returns an
  // empty list rather than null, the fallback to Stash's own rows below would not
  // run either. `fileScope` is set exactly when the answer is a file list (see
  // fetchGallery), which is the fact this needs.
  const physicalPages = answer.fileScope !== undefined;

  // readChapters converts a v1 field to file ids when the pages are file
  // occurrences; a v2 field read against deduplicated pages uses `images`.
  const own = readChapters(
    NS.pickField(answer.customFields, NS.CHAPTER_FIELD_NAME) || null,
    answer.pages,
    physicalPages
  );
  if (own) return own;

  if (answer.stashChapters.length === 0) return [];

  // Stash counts deduplicated images in path order. Physical pages are file
  // occurrences, so the translation is against the deduped ids and then moved onto
  // each image's first occurrence.
  const pathIds =
    answer.pathIds || answer.pages.map((page) => page.imageId || page.id);
  const translated = chaptersFromStash(answer.stashChapters, pathIds);
  return physicalPages ? toFileChapters(translated, answer.pages) : translated;
}

function remember(id: string, gallery: MangaReaderGallery): void {
  loaded.delete(id);
  loaded.set(id, gallery);

  while (loaded.size > CACHE_LIMIT) {
    const oldest = loaded.keys().next();
    if (oldest.done) break;
    loaded.delete(oldest.value);
  }
}

/** Draws whatever screen the lightbox is currently in */
function sync(lightbox: Element): void {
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
    shownAt = -1;
    relaid = true;
  }

  if (place < 0) {
    place = placeOf(gallery, lightbox);

    if (place < 0 && gallery.pages.length > 1) {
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
  const scrolling = settings.readingMode === "scroll";

  if (scrolling) {
    if (settings.showProgress) {
      ensureProgress(lightbox, progressState(gallery, at, lightbox, relaid));
    } else {
      removeProgress(lightbox);
    }
    ensureColumn(lightbox, gallery);
    return;
  }

  removeColumn();
  if (at >= 0 && settings.showProgress) {
    ensureProgress(lightbox, progressState(gallery, at, lightbox, relaid));
  } else {
    removeProgress(lightbox);
  }

  if (at < 0) return;

  if (
    at === shownAt &&
    container &&
    (container.childElementCount || awaiting === at)
  ) {
    return;
  }

  // Only now, with somewhere to draw: inserting the container is what hides the
  // carousel, and a gallery with nothing to show must not be left with a hidden
  // one and an empty screen of ours.
  ensureContainer(lightbox);
  if (!container) return;

  draw(gallery.screens[at], at);
}

/**
 * Everything the progress bar draws from, gathered at the moment it is drawn.
 *
 * The page the chapter name is asked for is the *reader's* page number, and the
 * answer comes from the same membership rule the header's own name uses — see
 * chapterAt — so the bar cannot name a different chapter than the header does.
 */
function progressState(
  gallery: MangaReaderGallery,
  at: number,
  lightbox: Element,
  relaid: boolean
): Parameters<typeof ensureProgress>[1] {
  const screen = gallery.screens[at];
  const scrolling = settings.readingMode === "scroll";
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
    idleMs: settings.progressIdleMs,
    // …and the same fact said to the bar itself, which is where the width it was holding
    // is forgotten. See `lastWidth` in progress.ts.
    relaid,
    // The ticks, and only the ticks: "chapter marks" is a setting about the bar, so the
    // list the bar draws its marks from is the one that is emptied. What the drag's
    // bubble says comes from `chapterNameAt` below, which reads the chapters whatever
    // this says — a reader who turned the marks off has not asked the bar to stop
    // knowing where the chapters are.
    chapters: settings.showChapterMarks ? gallery.chapters : [],
    chapterNameAt: (page) =>
      chapterAt(gallery.chapters, gallery.pages[page]?.id || "")?.title || "",
    locale: language,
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
function chromeState(
  gallery: MangaReaderGallery,
  lightbox: Element
): Parameters<typeof ensureChrome>[1] {
  const at = screenNow(gallery);
  const image =
    at < 0 ? null : gallery.images[gallery.screens[at].start] || null;
  const pageId = gallery.pages[pageAt(gallery, at)]?.id || "";

  return {
    image,
    number: Math.max(place, 0) + 1,
    total: gallery.pages.length,
    chapter: chapterAt(gallery.chapters, pageId),
    chapters: gallery.chapters,
    placed: gallery.chapters,
    settings,
    locale: language,
    zoomed: zoomedNow(),
    handlers: {
      onResetZoom: () => {
        // Which of the two zooms is in hand is the mode's business, and the button
        // does not care: what a reader pressing it means is "back to the size the
        // pages fit at", in whichever of the two that is.
        view = fitView();
        if (settings.readingMode === "scroll") {
          refitColumn(1);
          scrollTo = Math.max(place, 0);
        }
        applyView();
        sync(lightbox);
      },
      onChapter: (to: number) => {
        place = to;
        // A chapter is a page to go to, and in the column that means scrolling to it;
        // in the screen modes the next pass draws the screen it is in.
        if (settings.readingMode === "scroll") scrollTo = to;
        step();
      },
      onSetting: (next: Partial<MangaReaderSettings>) => {
        settings = writeSettings(next);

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
        shownAt = -1;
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
function watchClicks(lightbox: Element): void {
  if (clickRoot === lightbox) return;

  if (clickRoot) clickRoot.removeEventListener("click", onNavClick, true);

  lightbox.addEventListener("click", onNavClick, true);
  clickRoot = lightbox;
}

/**
 * Creates the container, or puts it back if React has taken it away.
 *
 * Called only when there is something to draw, which is what makes a gallery with
 * nothing to show harmless: no container, and the carousel never hidden.
 */
function ensureContainer(lightbox: Element): void {
  const display = lightbox.querySelector(SELECTOR_DISPLAY);

  if (!display) {
    deactivate();
    return;
  }

  watchClicks(lightbox);

  if (container && container.parentNode === display) return;

  if (container) {
    reinsers += 1;
    if (reinsers > MAX_REINSERTS) {
      console.error(
        "[mangaReader] the lightbox keeps removing the reader's container — " +
          "turning the spread view off rather than fighting it"
      );
      deactivate();
      return;
    }
  }

  if (!container) {
    container = document.createElement("div");
    container.className = CLASS_SPREAD;
    container.addEventListener("click", onSpreadClick);
    container.addEventListener("wheel", onSpreadWheel);
    container.addEventListener("mousedown", onSpreadPress);
    // The same area, for a finger — see the touch section below. Pointer events rather
    // than touch ones, and gated on the pointer not being a mouse: the mouse keeps the
    // handlers above, unchanged.
    container.addEventListener("pointerdown", onTouchDown);
    // The third mode's own way of moving the reader. Harmless in the other two: a
    // screen is not a scroll box and fires nothing.
    container.addEventListener("scroll", onColumnScroll);
    // An image that has not arrived measures nothing, and the progress bar is as wide
    // as the pages: this is the one event that says they are here, since a picture
    // finishing is not a change to the document for the observer to see.
    container.addEventListener(
      "load",
      () => {
        if (root) sync(root);
      },
      true
    );
  }

  // Stash's own layers above this one are positioned; this makes the display the
  // containing block for the container rather than the page.
  (display as HTMLElement).style.position = "relative";
  display.appendChild(container);
  lightbox.classList.add(CLASS_ACTIVE);
}

/**
 * The gallery the column was built for, or null when no column is up.
 *
 * A column is not redrawn per pass the way a screen is: its rows are every page of
 * the gallery, and rebuilding them would throw away the reader's scroll position —
 * which in this mode *is* where they are.
 */
let columnFor: string | null = null;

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
let columnIn: Element | null = null;
/** The page list the column was built from, so a revalidated one rebuilds it */
let columnPagesOf: MangaReaderPage[] | null = null;

/**
 * A page the column is to be scrolled to, or null when nothing has asked.
 *
 * Written only by the things that *move* the reader: a turn, a chapter, the bar, and
 * the mode being entered. Never by the reader's own scrolling, because a request put
 * in by that would be this plugin undoing what they just did.
 */
let scrollTo: number | null = null;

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
function ensureColumn(lightbox: Element, gallery: MangaReaderGallery): void {
  ensureContainer(lightbox);
  if (!container) return;

  container.classList.add(CLASS_SCROLL);
  // And the mode on the lightbox, for the one rule that is about Stash's own furniture
  // rather than this plugin's: the chevron that sits where this bar now is. See the
  // stylesheet.
  lightbox.classList.add(CLASS_SCROLLING);
  container.style.transform = "";
  view = fitView();

  let built = false;
  // **The pages, not only the gallery.** A revalidated gallery is rebuilt from a
  // fresh answer: same id and same container, a different list — and the column's
  // window and its offsets are that list's, so it is built again. A pass over a
  // cached gallery hands the same array back and changes nothing.
  if (
    columnFor !== gallery.id ||
    columnIn !== container ||
    columnPagesOf !== gallery.pages
  ) {
    buildColumn(container, gallery.pages, (page) => pageUrl(page));
    columnFor = gallery.id;
    columnIn = container;
    columnPagesOf = gallery.pages;
    built = true;
    // Nothing to wait for: every row's height comes from the page's own shape, so the
    // column is complete the moment it is built.
    awaiting = -1;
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
  const to = built ? place : scrollTo;
  scrollTo = null;
  if (to === null || to < 0) return;

  scrollColumnTo(container, to);
}

/**
 * Takes the column away, for a mode that draws screens.
 *
 * Only when there is one: this is called on every pass of the other two modes, and
 * doing its work then — clearing the class, and the transform with it — would be this
 * function undoing the zoom on every pass of a lightbox that never had a column in it.
 */
function removeColumn(): void {
  if (columnFor === null) return;

  columnFor = null;
  columnIn = null;
  columnPagesOf = null;
  forgetColumn();
  scrollTo = null;
  view = fitView();
  setColumnZoom(1);
  // And the screen is drawn again: while the column was up, nothing was drawn into
  // this container and `shownAt` still says the screen from before it — which the pass
  // would take for the screen already on show, leaving the reader the column's own rows
  // in a mode that has no column.
  shownAt = -1;
  container?.classList.remove(CLASS_SCROLL);
  root?.classList.remove(CLASS_SCROLLING);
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
function onColumnScroll(): void {
  const lightbox = root;
  if (!lightbox || !container) return;
  if (settings.readingMode !== "scroll" || !wanted()) return;

  const at = columnPageAt(container);
  if (at < 0) return;

  columnScrolled(container);

  if (at === place) return;

  place = at;
  sync(lightbox);
}

/**
 * How long a screen may be held back waiting for its images.
 *
 * Waiting is the point — two pages that arrive separately read as a flicker rather
 * than as a page — but waiting *forever* on one slow image is worse than either.
 * Past this, whatever has arrived is shown and the rest lands when it lands.
 */
const REVEAL_BUDGET_MS = 300;

NR.REVEAL_BUDGET_MS = REVEAL_BUDGET_MS;

/**
 * The page the reader is on in a gallery, by id, or null when they are not in it.
 *
 * Published for the Chapters tab, which cannot see the lightbox's own state and has
 * no business asking Stash's counter: the tab's form opens on the page somebody was
 * reading, and an *id* is what survives the two halves counting in different orders.
 */
NR.bridged = bridged;
NR.readingPageIdNow = (galleryId: string): string | null => {
  const gallery = loaded.get(galleryId);
  if (!gallery || place < 0) return null;

  return gallery.pages[place]?.id ?? null;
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
watchChapters((galleryId, chapters) => {
  const gallery = loaded.get(galleryId);
  if (!gallery) return;

  gallery.chapters = placeChapters(chapters, gallery.pages);
  if (root) sync(root);
});

// The zoom's arithmetic, published the way the layout's and the chapters' are: it is
// pure, it is where a bug would hide from a DOM test, and a test that can call it
// directly is the cheaper way to pin it.
NR.fitView = fitView;
NR.centred = centred;
NR.zoomed = zoomed;
NR.panned = panned;
NR.isZoomed = isZoomed;
NR.VIEW_MIN_ZOOM = VIEW_MIN_ZOOM;
NR.VIEW_MAX_ZOOM = VIEW_MAX_ZOOM;
NR.VIEW_STEP = VIEW_STEP;
NR.VIEW_CLICK_MS = VIEW_CLICK_MS;

// The progress bar's arithmetic, published for the same reason the zoom's is: the
// fractions and the snapping are where a mistake would be invisible in a DOM test.
NR.fractionOfPage = fractionOfPage;
NR.pageAtFraction = pageAtFraction;
NR.progressNodes = progressNodes;
NR.PROGRESS_SCRUB_MS = PROGRESS_SCRUB_MS;
NR.PROGRESS_IDLE_MS = PROGRESS_IDLE_MS;
// The three the reader's own slider is on: the default above, the longest it can ask for,
// and the two ends of it that are not lengths of time.
NR.PROGRESS_IDLE_MAX_MS = PROGRESS_IDLE_MAX_MS;
NR.PROGRESS_HOLD_MS = PROGRESS_HOLD_MS;
NR.PROGRESS_NEVER = PROGRESS_NEVER;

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
function fadeIn(element: HTMLElement): void {
  if (!settings.fade) return;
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
function decodedImage(image: HTMLImageElement): Promise<unknown> {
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
function draw(screen: MangaReaderScreen, at: number): void {
  if (!container) return;

  // A fresh draw supersedes any wait in flight: whatever was being waited for is
  // not what is being drawn now. See `awaiting` for what the wait is for.
  awaiting = -1;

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

  const mine = ++drawGeneration;
  let revealed = false;
  const reveal = (): void => {
    // Superseded by a later turn, or the mode went off while waiting.
    if (revealed || mine !== drawGeneration || !container) return;
    revealed = true;

    // The wait is over, and the screen is a screen the container's children can
    // answer for again — which is what tells a container React has taken away from
    // one that is merely empty because nothing was drawn yet.
    if (awaiting === at) awaiting = -1;

    container.textContent = "";
    // Where the reader is looking, one screen on: the middle of it, at whatever
    // zoom they were reading at. Stash does the same on its own image change, and
    // resetting it here — with the screen rather than with the turn — covers the
    // other ways a screen arrives: a chapter, a shift of the pairing, a re-lay.
    view = centred(view);
    applyView();

    container.classList.toggle(CLASS_SINGLE, screen.pages.length === 1);
    boxes.forEach((box) => {
      container?.appendChild(box);
    });
    fadeIn(container);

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
    awaiting = at;
    Promise.all(images.map(decodedImage)).then(reveal);
    window.setTimeout(reveal, REVEAL_BUDGET_MS);
  }

  shownAt = at;

  const gallery = current();
  if (!logged && gallery) {
    logged = true;
    // One line per read, on the first gallery of the session: what was paired, and
    // where the switch that shifts it lives. The first thing to look at when the
    // pairs look wrong.
    console.info(
      "[mangaReader] " +
        gallery.screens.length +
        " screen(s) from " +
        gallery.pages.length +
        " page(s), offset " +
        (settings.offset ? 1 : 0) +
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
function preload(at: number): void {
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

// ── Moving the lightbox, a page at a time ──────────────────────────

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
function pageAt(gallery: MangaReaderGallery, at: number): number {
  if (settings.readingMode === "scroll") return Math.max(place, 0);
  return at < 0 ? -1 : gallery.screens[at].start;
}

/** The page the lightbox says it is on, 0-based, or null when it cannot be read */
/**
 * Where the reader is on screen, as a screen index, or -1 when it is nowhere yet.
 *
 * A screen is what the reader draws; `place` is a page. This is the one conversion
 * between them, and the only thing a turn has to know.
 */
function screenNow(gallery: MangaReaderGallery): number {
  if (place < 0) return -1;
  return screenAt(gallery.screens, place);
}

/**
 * Stops drawing, and undoes everything drawing changed.
 *
 * Leaves the lightbox as it was found: the carousel visible again, the display's
 * positioning restored, the container gone. Nothing here assumes it is in a good
 * state — the mode can be turned off from the options menu at any moment, and the
 * lightbox may already be closing.
 */
function deactivate(): void {
  if (container) {
    container.remove();
    container = null;
  }

  // A new container is a new view — see ensureContainer, which is where it is made.
  // This much is for the container that had one: the lightbox is gone and nothing
  // should be waiting on its release.
  view = fitView();
  pressed = null;
  held = false;

  // The header goes with the drawing, and the lightbox gets Stash's own back: the
  // class that hides its chrome is the one that carries this plugin's.
  if (root) {
    removeChrome(root);
    removeProgress(root);
    root.classList.remove(CLASS_TAKEOVER);
  }
  forgetOpenMenu();
  place = -1;

  if (root) {
    root.classList.remove(CLASS_ACTIVE);
    const display = root.querySelector(SELECTOR_DISPLAY) as HTMLElement | null;
    if (display) display.style.position = "";
  }

  shownAt = -1;
}

function closeLightbox(): void {
  handedFor = null;
  place = -1;
  // Any read in flight belongs to the element being closed; a reopen starts its
  // own. The answer still checks the element, so this is a tidy-up, not the guard.
  pending = null;
  forgetOpenMenu();

  if (clickRoot) {
    clickRoot.removeEventListener("click", onNavClick, true);
    clickRoot = null;
  }

  deactivate();
  root = null;
  galleryId = null;
  logged = false;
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
let fittedWith: number | null = null;

function refitColumn(next: number): void {
  if (!container) return;

  // The pages stay centred: the fit takes the bar's room off *both* sides of the width,
  // so the middle of a page stays the middle of the picture area and the bar gets the
  // same space on either hand. Nothing is padded or shifted — a page moved across to
  // make room is a page the reader has to find again.
  const reserve = barReserve(container.getBoundingClientRect());
  fittedWith = reserve;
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
function refitIfReserveChanged(): void {
  if (!container) return;
  if (barReserve(container.getBoundingClientRect()) !== fittedWith) {
    refitColumn(columnZoom());
  }
}

function measureAgain(): void {
  // The column's fit is a measurement of the box rather than a share of it — a page is
  // only ever as wide as one screenful is tall — so a window that changed size has
  // changed it, and the rows are in pixels and would keep the old size without this.
  // The other two modes measure themselves as they draw; this one has nothing to draw.
  if (settings.readingMode === "scroll") refitColumn(columnZoom());
  if (root) sync(root);
}

// ── The lightbox's chapters ────────────────────────────────────────

/**
 * Hands the lightbox the list this plugin is drawing from.
 *
 * The images and nothing else: the chapters are this half's own menu now, and what
 * Stash needs the list for is its own footer — the name of the page and the way back
 * to the gallery it came from.
 *
 * Stash shows a chapter menu of its own, and jumps with it — `gotoPage`, which is
 * `setIndex` and lands instantly. What it will not do is show that menu for a
 * lightbox whose list is not in path order, because its chapters' numbers count in
 * path order and would point at the wrong images. Both halves of that are about
 * the *numbers*, not the menu: hand it a list and a set of chapters whose numbers
 * count in that list, and its own menu is right — in any order at all.
 *
 * Which is what this does. The images are the ones the reader draws, in the order
 * it drew them; the chapters are the reader's, numbered by where each begins on
 * screen. What appears is Stash's own chapter menu, in its own place, with this
 * plugin's chapters in it, and clicking one is Stash's own instant jump.
 *
 * **Only on a list that has been verified**, and only when a bridge is mounted to
 * receive it: a list that does not match what the lightbox is showing would not be
 * a takeover but a swap to something else, and there is no bridge on a page with no
 * list behind the lightbox — where Stash's own chapters are already there and
 * already right.
 */
function handOverChapters(
  lightbox: Element,
  gallery: MangaReaderGallery
): void {
  if (!bridged()) return;
  if (handedFor?.lightbox === lightbox && handedFor.gallery === gallery.id)
    return;

  handedFor = { lightbox, gallery: gallery.id };
  takeOver({
    images: gallery.images,
    totalCount: gallery.images.length,
  });
}

// ── The switch in the lightbox's own options menu ──────────────────

/**
 * Adds this plugin's switches to the lightbox's options popover, once per opening.
 *
 * The same markup Stash's own options use (a `form-group` holding `form-check`s),
 * so they read as part of the menu rather than as something bolted on. Injected
 * into whatever popover is on screen at the time, because the popover is rebuilt
 * from scratch each time it is opened — which is also why these cannot be React
 * components of ours: there is no patch point in there.
 *
 * The mode switch is always there. The offset one appears only while a gallery is
 * in hand, because the offset is a page pairing and there is no pairing without
 * one — and it is the escape hatch for a page that was taken for a spread and was
 * not one, so it belongs where the reader looks when the pairs look wrong.
 *
 * A reader who opens the menu before this plugin has read a gallery's language
 * gets the English wording; the next opening has the right one.
 */
/**
 * The switches are not injected into Stash's options popover any more.
 *
 * They were, and that popover is inside the header this plugin hides — two homes for
 * one setting, and the one a reader could reach was the one that turned the reader off
 * behind its own back. There is one home now, and it is the reader's own: see
 * chrome.ts.
 */

function keysBelongTo(target: HTMLElement | null): boolean {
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
function noteClickedCard(event: Event): void {
  const target = event.target as Element | null;
  if (!target || typeof target.closest !== "function") return;

  const link = target
    .closest(".gallery-card")
    ?.querySelector('a[href^="/galleries/"]');
  const match = /^\/galleries\/(\d+)/.exec(link?.getAttribute("href") || "");
  clickedGalleryId = match ? match[1] : null;
}

/**
 * Asks which of this plugin's galleries an image is in, once per image.
 *
 * `whenAnswered` runs when the answer is in hand, and immediately when it already
 * was. The question is never asked twice: `askedAboutImage` stays set even after an
 * answer of "none of yours", which is what keeps a page of images from becoming a
 * query per hover, per click and per observer callback.
 */
function askAboutImage(imageId: string, whenAnswered: () => void): void {
  if (askedAboutImage[imageId]) {
    if (imageId in galleriesOfImage) whenAnswered();
    return;
  }

  askedAboutImage[imageId] = true;
  galleryIdOfImage(imageId).then(
    (galleryId) => {
      galleriesOfImage[imageId] = galleryId;
      whenAnswered();
    },
    (e: unknown) => {
      // A question that could not be asked is one worth asking again — the reader
      // gets Stash's own lightbox in the meantime.
      delete askedAboutImage[imageId];
      console.error(
        "[mangaReader] could not ask which gallery this image is in:",
        e
      );
    }
  );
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
function prefetchImage(event: Event): void {
  if (galleryIdFromPath(window.location.pathname)) return;

  const target = event.target as HTMLImageElement | null;
  const imageId = /\/image\/([^/]+)\//.exec(target?.src || "")?.[1];
  if (imageId) askAboutImage(imageId, () => {});
}

function onKeyDown(event: KeyboardEvent): void {
  if (!event.isTrusted || !wanted() || !root) return;

  const lightbox = root;
  const gallery = current();
  if (!gallery) return;

  if (event.key === "o" || event.key === "O") {
    if (event.repeat) return;
    // The shift is a shift of the pairing, and the column has no pairing to shift.
    if (settings.readingMode !== "double") return;

    setOffset(gallery, !settings.offset);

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
function turnBy(lightbox: Element, direction: 1 | -1): boolean {
  const gallery = current();
  if (!gallery) return false;

  // One page in the column, rather than a screenful: a screenful is however much
  // fits, which is a measurement and a different answer on every window — and a page
  // is what the counter counts and what a turn is called in the other two modes
  // ("left and right move a *screen*, not a page" is true there because a screen is
  // the unit there).
  if (settings.readingMode === "scroll") {
    const next = Math.min(
      Math.max(place + direction, 0),
      gallery.pages.length - 1
    );
    if (next === place) return false;

    place = next;
    scrollTo = next;
    sync(lightbox);
    return true;
  }

  const at = screenNow(gallery);
  if (at < 0) return false;

  const steps = stepsToAdjacent(gallery.screens, place, direction);
  if (steps === 0) return false;

  // Straight to it: the pages are all here, so a turn is where the reader is going
  // rather than an errand aimed at a lightbox that has to be waited for. `sync` draws
  // the screen the new place is in.
  place += steps;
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
function pictureWidth(pages: number): number {
  if (!container || pages <= 0) return 0;

  // Two queries rather than one descendant selector, because the tests' DOM answers a
  // selector of one class and a selector of one tag, and nothing with a space in it —
  // and because this is what it means: the boxes a screen is made of, and the picture in
  // each. A column's row is not one of these boxes.
  const images = Array.from(
    container.querySelectorAll("." + CLASS_PAGE)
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
function seekTo(lightbox: Element, at: number): void {
  const gallery = current();
  if (!gallery) return;

  place = Math.min(Math.max(at, 0), gallery.pages.length - 1);
  // The column goes where the seek asked: it is the only mode where the place and
  // what is on screen are two different things, so it is the only one that has to be
  // told. Idempotent, so a seek that changes nothing scrolls nowhere.
  if (settings.readingMode === "scroll") scrollTo = place;

  sync(lightbox);
}

/**
 * The icon Stash put inside one of its nav buttons, or "" when there is none.
 *
 * Walked rather than queried, and by hand: the two buttons are the same component
 * twice, so this is what tells them apart, and `data-icon` is Font Awesome's own
 * attribute rather than a class of Stash's that could be renamed.
 */
function navIcon(button: Element): string {
  for (const child of Array.from(button.children)) {
    const name = (child as HTMLElement).dataset?.icon;
    if (name) return name;
  }
  return "";
}

/** Which way a click on Stash's nav buttons goes, or 0 for anything else */
function navDirection(target: Element | null): 1 | -1 | 0 {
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
function onNavClick(event: Event): void {
  if (!wanted() || !container || !root) return;

  const direction = navDirection(event.target as Element | null);
  if (!direction) return;

  if (turnBy(root, direction)) {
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
function isOnPage(event: Event): boolean {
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
function onSpreadClick(event: Event): void {
  const lightbox = root;
  if (!lightbox || !container) return;

  // **One touch, one page.** The browser sends a click after a tap and after a swipe,
  // and the touch handlers above have already turned the page (or decided not to):
  // letting this one through would turn a second. See onTouchUp.
  if (answeredByTouch(event)) return;

  // The release behind this click was not one of Stash's clicks — it was a pan, or a
  // press that lasted — and a press and a release on one element is a click whether
  // or not either of those is true. Turning the page as well would mean every drag
  // cost a page. See onSpreadRelease.
  if (held) {
    held = false;
    return;
  }

  // A page in the column is not something to turn: there is no page on either side of
  // it, only more of the same column, which the reader scrolls. The letterbox below
  // still closes the lightbox, so this is the one click that means nothing.
  if (settings.readingMode === "scroll" && isOnPage(event)) return;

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
NR.WHEEL_TURN = WHEEL_TURN;
NR.WHEEL_REST_MS = WHEEL_REST_MS;
// The wheel's own arithmetic, published for the readers of it that are not this file: the
// tests, which have no wheel to roll, and the panel, which shows what each chord is bound to
// rather than what is stored in the settings.
NR.wheelGesture = wheelGesture;
NR.wheelDelta = wheelDelta;
NR.wheelEffect = wheelEffect;

/** What the wheel has travelled since the last screen it turned */
let wheelRun = 0;
/** The timer that forgets it once the wheel has stopped */
let wheelRest: number | null = null;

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
function actionOf(gesture: MangaReaderWheelGesture): MangaReaderWheelAction {
  return settings.wheel[gesture];
}

function onSpreadWheel(event: Event): void {
  const lightbox = root;
  if (!lightbox || !container) return;

  const wheel = event as WheelEvent;
  const scrolling = settings.readingMode === "scroll";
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
    view = zoomed(view, delta < 0 ? VIEW_STEP : 1 / VIEW_STEP);
    applyView();
    redrawChrome();
    return;
  }

  if (effect === "pan") {
    view = panned(view, 0, delta < 0 ? -VIEW_PAN_STEP : VIEW_PAN_STEP);
    applyView();
    redrawChrome();
    return;
  }

  wheelRun += delta;

  if (wheelRest !== null) window.clearTimeout(wheelRest);
  wheelRest = window.setTimeout(() => {
    wheelRest = null;
    wheelRun = 0;
  }, WHEEL_REST_MS);

  while (Math.abs(wheelRun) >= WHEEL_TURN) {
    const forward = wheelRun > 0;
    wheelRun -= forward ? WHEEL_TURN : -WHEEL_TURN;

    // Nothing that way: keep nothing of what it travelled, or the next notch of the
    // same wheel would turn a page the reader is already on the edge of.
    if (!turnBy(lightbox, forward ? 1 : -1)) {
      wheelRun = 0;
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
function onSpreadPress(event: Event): void {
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
    pressed = null;
    dragFrom = null;
    held = false;
    return;
  }

  // In the column the press begins a *scroll* the reader makes with the pointer,
  // which is what a drag on a column of pages means: the same movement the wheel
  // makes, on the same scroll box, so the two cannot disagree about where the reader
  // is. Nothing is transformed — a pan is a transform, and this container scrolls.
  if (settings.readingMode === "scroll") {
    if (!container) return;

    dragFrom = {
      x: press.clientX,
      y: press.clientY,
      left: container.scrollLeft || 0,
      top: container.scrollTop || 0,
      at: press.timeStamp,
    };
    held = false;
    press.preventDefault();
    document.addEventListener("mousemove", onSpreadMove);
    document.addEventListener("mouseup", onSpreadRelease);
    return;
  }

  pressed = { x: press.clientX, y: press.clientY, at: press.timeStamp };
  held = false;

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
let dragFrom: {
  x: number;
  y: number;
  left: number;
  top: number;
  at: number;
} | null = null;

/** Where the pointer went down, and when: the two halves of Stash's click test */
interface MangaReaderPress {
  /** Where the press landed, which is what says whether the pointer moved at all */
  x: number;
  y: number;
  /** When it landed, which is what says whether it lasted long enough to be a pan */
  at: number;
}

let pressed: MangaReaderPress | null = null;

/**
 * Whether the press that has just ended was anything but a click.
 *
 * Read by the click handler, which cannot tell for itself: a press and a release on
 * one element is a click whether or not the pointer went anywhere in between, and
 * whether or not it took a second to do it.
 */
let held = false;

function onSpreadMove(event: Event): void {
  if (!container) return;

  // The column's drag: the box follows the pointer, which is a scroll like any other
  // — and this is why it needs no guard against the wheel. Both of them move the same
  // scroll position, so neither can be surprised by the other, and the pass that reads
  // it afterwards reads a scroll that happened rather than one this half arranged.
  if (dragFrom) {
    const drag = event as MouseEvent;
    container.scrollLeft = dragFrom.left - (drag.clientX - dragFrom.x);
    container.scrollTop = dragFrom.top - (drag.clientY - dragFrom.y);

    // Anything at all is a drag, so the release after one is not a click on a page —
    // and in this mode a click does nothing anyway, which is the one place the two
    // modes agree for different reasons.
    held = true;
    return;
  }

  if (!pressed) return;

  const move = event as MouseEvent;
  const dx = move.clientX - pressed.x;
  const dy = move.clientY - pressed.y;

  // Anything at all is a drag: Stash's own test is whether the pointer is where it
  // went down, to the pixel, because a hand that meant to click does not move.
  held = true;

  // The pages follow the pointer by the distance moved *since the last event*, so
  // that a long drag does not chase one accumulated offset from where it began.
  pressed.x = move.clientX;
  pressed.y = move.clientY;

  view = panned(view, dx, dy);
  applyView();
}

function onSpreadRelease(event: Event): void {
  document.removeEventListener("mousemove", onSpreadMove);
  document.removeEventListener("mouseup", onSpreadRelease);

  // Stash's other half: a press that lasted is not the tap that turns a page, even
  // if the pointer stayed put. A reader who pressed and thought better of it has
  // asked for nothing.
  const release = event as MouseEvent;
  const from = dragFrom || pressed;
  if (from && release.timeStamp - from.at > VIEW_CLICK_MS) held = true;

  dragFrom = null;
  pressed = null;
}

// ── Touch ──────────────────────────────────────────────────────────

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
const touches = new Map<number, MangaReaderTap>();
/** The first finger of this gesture, while it is the only one */
let touchDown: { x: number; y: number; at: number; multi: boolean } | null =
  null;
/** Where the last move left the finger, for a pan's deltas */
let touchPan: { x: number; y: number } | null = null;
/** The pinch in hand: the zoom and view it began from, and the point it holds */
let pinch: {
  startZoom: number;
  startDistance: number;
  anchor: { x: number; y: number };
  view: MangaReaderView;
} | null = null;
/** The last tap lifted, for the double tap's time-and-place test */
let lastTap: MangaReaderTap | null = null;
/**
 * When the last touch that answered for itself ended, on the events' own clock.
 *
 * The click the browser sends after a touch carries a timestamp from the same clock,
 * so this is what tells it apart from a mouse click that has every right to turn a
 * page. Cleared as it is used, and old enough after half a second.
 */
let touchAnsweredAt = 0;
/** How long after a touch its click may still arrive */
const TOUCH_CLICK_GRACE_MS = 500;

/**
 * A screen point in the pages' own space — from the container's middle, before the
 * transform. What a zoom about a point needs: see zoomedAbout in zoom.ts.
 */
function localPoint(x: number, y: number): { x: number; y: number } {
  if (!container) return { x: 0, y: 0 };
  const rect = container.getBoundingClientRect();
  const zoom = view.zoom || 1;
  return {
    x: (x - ((rect.left || 0) + (rect.width || 0) / 2) - view.x) / zoom,
    y: (y - ((rect.top || 0) + (rect.height || 0) / 2) - view.y) / zoom,
  };
}

/** The zoom the column should be drawn at, keeping the reader where they were */
function zoomColumnTo(next: number): void {
  const lightbox = root;
  if (!container || !(next > 0)) return;

  const was = columnZoom();
  if (Math.abs(next - was) < 1e-6) return;

  // Where the reader is *in the column*, read before the pages change size — a read
  // forces the layout, so read after it and this is already the clamped new position
  // rather than the one they were reading at.
  const wasAt = {
    top: container.scrollTop || 0,
    left: container.scrollLeft || 0,
  };

  refitColumn(next);

  // Put back in proportion: a row's height is its width times its own ratio, so a
  // zoom multiplies *every* height by the same factor — the position that keeps the
  // same words under the eyes is the old one times that factor. Snapping to the
  // page's own top instead is a reader in the middle of a long page thrown back to
  // the beginning of it.
  container.scrollTop = wasAt.top * (next / was);
  container.scrollLeft = wasAt.left * (next / was);

  if (lightbox) sync(lightbox);
}

/** One finger down: the start of whatever this gesture turns out to be */
function onTouchDown(event: Event): void {
  const down = event as PointerEvent;
  if (down.pointerType === "mouse") return;
  if (!wanted() || !root || !container) return;

  touches.set(down.pointerId, {
    x: down.clientX,
    y: down.clientY,
    at: down.timeStamp,
  });

  if (touches.size === 1) {
    touchDown = {
      x: down.clientX,
      y: down.clientY,
      at: down.timeStamp,
      multi: false,
    };
    touchPan = { x: down.clientX, y: down.clientY };
  } else if (touches.size === 2) {
    // A second finger ends the tap or swipe the first had begun: this is a pinch, and
    // a page turn on the way out of it would be one nobody asked for.
    if (touchDown) touchDown.multi = true;
    const [a, b] = [...touches.values()];
    const at = pinchPoints(a, b);
    pinch =
      settings.readingMode === "scroll"
        ? {
            startZoom: columnZoom(),
            startDistance: at.distance,
            anchor: { x: 0, y: 0 },
            view,
          }
        : {
            startZoom: view.zoom,
            startDistance: at.distance,
            anchor: localPoint(at.x, at.y),
            view,
          };
  }

  document.addEventListener("pointermove", onTouchMove);
  document.addEventListener("pointerup", onTouchUp);
  document.addEventListener("pointercancel", onTouchUp);
}

/** The fingers moved: a pinch, or a pan when the pages are zoomed */
function onTouchMove(event: Event): void {
  const move = event as PointerEvent;
  if (!touches.has(move.pointerId)) return;

  touches.set(move.pointerId, {
    x: move.clientX,
    y: move.clientY,
    at: move.timeStamp,
  });

  // A pinch is read from the two fingers that are down, whatever the first one did.
  if (pinch && touches.size >= 2) {
    const [a, b] = [...touches.values()];
    const at = pinchPoints(a, b);
    const zoom = pinched(pinch.startZoom, pinch.startDistance, at.distance);
    if (zoom === pinch.startZoom) return;

    if (settings.readingMode === "scroll") {
      zoomColumnTo(zoom);
      pinch.startZoom = zoom;
      return;
    }

    view = zoomedAbout(pinch.view, zoom, pinch.anchor);
    pinch.view = view;
    pinch.startZoom = zoom;
    pinch.startDistance = at.distance;
    applyView();
    return;
  }

  if (!touchDown || touchDown.multi) return;

  const from = touchPan || touchDown;
  const dx = move.clientX - from.x;
  const dy = move.clientY - from.y;
  touchPan = { x: move.clientX, y: move.clientY };

  // The column's one-finger gesture is the browser's own scrolling: nothing here.
  if (settings.readingMode === "scroll" || !isZoomed(view)) return;

  view = panned(view, dx, dy);
  applyView();
}

/** The last finger lifted, or was cancelled: what the gesture was is decided here */
function onTouchUp(event: Event): void {
  const up = event as PointerEvent;
  if (!touches.has(up.pointerId)) return;

  touches.delete(up.pointerId);

  if (touches.size > 0) {
    // One of two fingers left: the pinch is over, and the finger still down may pan —
    // but it is not the start of a new tap.
    touchDown = null;
    touchPan = null;
    pinch = null;
    return;
  }

  document.removeEventListener("pointermove", onTouchMove);
  document.removeEventListener("pointerup", onTouchUp);
  document.removeEventListener("pointercancel", onTouchUp);

  const wasPinch = pinch !== null;
  const start = touchDown;
  touchDown = null;
  touchPan = null;
  pinch = null;

  // Every touch that ends here answers for itself, so the click that follows is not
  // this page's business. See answeredByTouch and onSpreadClick.
  touchAnsweredAt = up.timeStamp;

  if (up.type === "pointercancel" || !start || start.multi || wasPinch) return;
  if (!root) return;

  const lightbox = root;
  const dx = up.clientX - start.x;
  const dy = up.clientY - start.y;
  const gesture = touchGesture(dx, dy, up.timeStamp - start.at);

  if (gesture === "tap") {
    const tap = { x: up.clientX, y: up.clientY, at: up.timeStamp };
    if (isDoubleTap(lastTap, tap)) {
      lastTap = null;
      toggleZoomAt(lightbox, tap.x, tap.y);
      return;
    }

    lastTap = tap;
    tapAt(lightbox, tap.x);
    return;
  }

  lastTap = null;
  if (gesture !== "forward" && gesture !== "back") return;

  // A drag on a zoomed screen is a pan, and a pan does not turn pages. The column is
  // not asked: its swipe is the page turn it always was, and it has no pan.
  if (settings.readingMode !== "scroll" && isZoomed(view)) return;

  turnBy(lightbox, gesture === "forward" ? 1 : -1);
}

/** A tap on a third of the screen: one page, or nothing in the middle */
function tapAt(lightbox: Element, x: number): void {
  if (!container) return;

  // A page in the column is not something to turn, exactly as a mouse click there is
  // not: there is only more of the same column on either side of it.
  if (settings.readingMode === "scroll") return;

  const rect = container.getBoundingClientRect();
  const zone = tapZone(x, rect.left || 0, rect.width || 0);
  if (!zone) return;

  turnBy(lightbox, zone);
}

/** A double tap: the fit and TOUCH_ZOOM, about the place tapped */
function toggleZoomAt(lightbox: Element, x: number, y: number): void {
  if (settings.readingMode === "scroll") {
    zoomColumnTo(columnZoom() === 1 ? TOUCH_ZOOM : 1);
    return;
  }

  view = isZoomed(view)
    ? fitView()
    : zoomedAbout(fitView(), TOUCH_ZOOM, localPoint(x, y));
  applyView();
  redrawChrome();
  void lightbox;
}

/** Whether the click in hand is the one a touch already answered for */
function answeredByTouch(event: Event): boolean {
  if (touchAnsweredAt === 0) return false;

  const within = event.timeStamp - touchAnsweredAt < TOUCH_CLICK_GRACE_MS;
  if (within) touchAnsweredAt = 0;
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
function applyView(): void {
  if (!container) return;

  // In the column there is no transform — the zoom is the pages' own width, and a
  // transform on a scroll box would leave its scroll range behind (see scroll.ts). The
  // class is toggled all the same, because what it says is that there is something here
  // to drag, which is true of a zoomed column: the drag scrolls it.
  if (settings.readingMode !== "scroll") {
    container.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
  }
  container.classList.toggle(CLASS_ZOOMED, zoomedNow());
}

/** Whether the pages are drawn larger than the size they fit at, in either mode */
function zoomedNow(): boolean {
  if (settings.readingMode === "scroll") return columnZoom() !== 1;
  return isZoomed(view);
}

/**
 * Draws the header again, because a zoom is a thing the header says something about.
 *
 * Through `sync` rather than at the header directly: it is the one path that decides
 * what is drawn, it is cheap when nothing has changed, and a second way in would be a
 * second set of conditions to keep in step with the first.
 */
function redrawChrome(): void {
  if (root) sync(root);
}

/**
 * Shifts a gallery's pairing by one page, or puts it back, and remembers it.
 *
 * Two ways in — the key and the switch in the options menu — and both come through
 * here, so they cannot disagree about what the offset is.
 */
function setOffset(gallery: MangaReaderGallery, next: boolean): void {
  settings = writeSettings({ offset: next });

  // Laid out again here rather than left to the pass, because the turn that follows
  // (the O key) is arithmetic on the screens: they have to be this gallery's own
  // before it happens.
  gallery.screens = laidOut(gallery.pages);
  gallery.pairedWith = pairingKey();
  shownAt = -1;

  step();
}

/**
 * The page the reader is on, as Stash's own router last reported it.
 *
 * `null` until the first report, which is the page as it already stands rather than
 * a move away from it — Stash dispatches on mount as well as on every change.
 */
let seenPath: string | null = null;

/** Stash's "stash:location" payload, which is `Event.dispatch("location", ...)` */
type LocationEvent = {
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
function onLocation(event: unknown): void {
  const path = (event as LocationEvent)?.detail?.data?.location?.pathname;
  if (typeof path !== "string") return;

  const moved = seenPath !== null && path !== seenPath;
  seenPath = path;

  // A card click answers about the page it was on. A page the reader has left is
  // not a page whose card opened the next lightbox.
  if (moved) clickedGalleryId = null;

  if (moved && root) pressEscape();
}

// ── Wiring ─────────────────────────────────────────────────────────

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
  NS.watchStore(() => step());

  // The settings live with the library now, so they arrive with it — asynchronously,
  // and possibly after a lightbox is already open and reading. What a change to them
  // means for the pages is the same thing it means when they are changed from the
  // lightbox's own menu, and it happens in the same place: the pass, comparing what this
  // gallery was laid out by against what is set now (see pairingKey). So this only has to
  // put the new values in `settings` and ask for a pass.
  NS.watchReaderSettings?.(() => {
    // Nothing on the server is not the same as nothing set. A library that has never been
    // written to answers with null, and re-reading the settings then would be the
    // server's *silence* undoing whatever this session or this browser had chosen — which
    // it did, on every navigation, until this line was here: the notification is the same
    // one the store uses, so it fires for reasons that have nothing to do with settings.
    if (NS.readerSettingsRaw === null) return;

    settings = readSettings();

    // And this *is* one of the plugin's own settings, read straight off the managing
    // half's state rather than out of the reader's JSON: turning reading off has to hand
    // the lightbox back where it stands, and stopping drawing over it is not enough —
    // the chrome and the container are this half's and have to be taken away by it.
    if (!NS.readerTakeover) {
      if (root) deactivate();
      return;
    }

    if (root) sync(root);
  });

  // The switch is a setting, not a mode: nothing is drawn until the reader turns it
  // on, but the observer has to be running for the switch to be there at all.
  step();
}
