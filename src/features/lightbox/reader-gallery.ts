/**
 * Gallery lookup, loading, revalidation and the per-pass decision in the reader.
 *
 * @packageDocumentation
 */
import { chapterManagementActiveFor } from "@/core/fields";
import { currentGalleryImagesId, pathNow } from "@/core/location";
import { rememberRecent, touchRecent } from "@/utils/lru";
import { fetchGalleryFileCount } from "@/core/gallery-files";
import { settings as pluginSettings } from "@/core/settings";
import { markedInStore } from "@/core/store/store-bridge";
import { readSettings } from "@/core/settings/reader";
import { syncChaptersTab } from "@/features/chapters/chapters-tab";
import {
  type MangaReaderChapter,
  type MangaReaderPlacedChapter,
  pageImageId,
  placeChapters,
} from "@/features/chapters/chapters";
import { chaptersOf } from "@/features/chapters/chapters-source";
import { bridged, openReader } from "./stash/bridge";
import { layout } from "./layout/spreads";
import {
  type GalleryAnswer,
  SELECTOR_LIGHTBOX,
  carouselImage,
  carouselSlides,
  fetchFilteredGallery,
  fetchFilteredGalleryPaged,
  fetchGallery,
  fetchGalleryPaged,
  fetchImageCount,
  fetchImagesPage,
  imageGalleryIds,
  isPathAscending,
  lightboxCounter,
  lightboxIsFiltered,
  lightboxIsLoading,
  lightboxOrder,
  lightboxImagesFromGalleryImages,
  pagesFromGalleryImages,
  pathOrder,
  sceneGalleryViewer,
} from "./stash/stash-lightbox";
import {
  type StashImageListIdentity,
  type StashImageListPager,
  type StashImageListSnapshot,
  currentImageListPager,
  currentImageListSnapshot,
  filteredQueryFor,
  pagedQueryFor,
  sameImageListIdentity,
} from "./stash/image-list";
import {
  DEFAULT_PAGE_SIZE,
  fetchGalleryDefaultPageSize,
} from "./stash/page-size";
import {
  imageSourceId,
  isImageSourceId,
  isWindowed,
  pageAt,
  pageBase,
  pageTotal,
} from "./paged";
import type { MangaReaderGallery, MangaReaderOrder } from "./types";
import type { MangaReaderPage, MangaReaderScreen } from "./layout/spreads";
import type { GalleryFileScope } from "@/core/gallery-files";
import { type MangaReaderListSync, reader } from "./reader-state";
import { CLASS_ACTIVE, CLASS_TAKEOVER } from "./reader";
import {
  applyChromeState,
  closeLightbox,
  deactivate,
  sync,
} from "./reader-render";
import { showLoading } from "./loading";
import { syncLightboxScrollbar } from "./scrollbar-gutter";

const CACHE_LIMIT = 8;
const IMAGE_GALLERY_LIMIT = 128;
const LIST_PAGE_SYNC_MS = 150;
let imageSourceSerial = 0;
let listPageTimer: number | null = null;
let listPageTimerTarget: number | null = null;
let listOriginChecked = false;

function isStandaloneImageListPath(pathname: string): boolean {
  return (
    pathname === "/images" ||
    pathname === "/images/" ||
    /^\/galleries\/\d+\/add\/?$/.test(pathname) ||
    /^\/(?:performers|studios|tags)\/\d+\/images\/?$/.test(pathname)
  );
}

function openingStandaloneImage(
  lightbox: Element
): StashImageListSnapshot | null {
  if (
    pluginSettings.readerTakeover !== "everything" ||
    !isStandaloneImageListPath(pathNow())
  ) {
    return null;
  }
  const snapshot = currentImageListSnapshot("");
  if (!snapshot || !snapshotMatchesLightbox(snapshot, lightbox)) return null;
  return snapshot;
}

/**
 * The gallery a lightbox belongs to, or null when nothing says yet.
 *
 * The path answers it on the gallery's Images page (not the Add panel, whose
 * candidate list is not the gallery). A scene page with one gallery also draws
 * that gallery's bare image grid below its card; neither path nor card names the
 * gallery there, so the plugin asks the server which galleries the on-screen
 * image is in. Every other image list — `/images`, performer/tag image tabs, the
 * gallery Add panel — is left to Stash.
 *
 * Asked rather than read out of the page, and that is a correction: the page's
 * markup was tried first and does not hold on a real one. See the note there.
 *
 * Null is "not yet" as much as "no": the carousel is unreadable for a moment after
 * a lightbox opens, and the answer to the query arrives later still. The observer
 * calls back on the next change, and the resolve below calls back itself.
 */
/** The first of these galleries the store marks as manga, or null. */
function markedGalleryOf(galleryIds: string[]): string | null {
  for (let i = 0; i < galleryIds.length; i++) {
    if (markedInStore(galleryIds[i]) === true) return galleryIds[i];
  }
  return null;
}

/**
 * The gallery to read for an image on a scene page.
 *
 * A marked gallery wins whenever there is one. When none is marked, the
 * all-galleries scope can only choose an unambiguous single gallery; an image
 * shared by several galleries is left to Stash rather than guessing.
 *
 * @param galleryIds - The galleries containing the image
 * @returns The gallery id to read, or null when none is eligible
 */
function imageGalleryOf(galleryIds: string[]): string | null {
  const marked = markedGalleryOf(galleryIds);
  if (marked) return marked;
  if (
    pluginSettings.readerTakeover !== "all" &&
    pluginSettings.readerTakeover !== "everything"
  ) {
    return null;
  }
  return galleryIds.length === 1 ? galleryIds[0] : null;
}

/**
 * How the current scope treats one gallery: read it, wait for the store's mark,
 * or leave it to Stash.
 *
 * @param id - The gallery id
 * @returns The takeover decision for the gallery
 */
function takeoverDecision(id: string): "read" | "wait" | "leave" {
  if (isImageSourceId(id)) {
    return pluginSettings.readerTakeover === "everything" ? "read" : "leave";
  }
  const scope = pluginSettings.readerTakeover;
  if (scope === "off") return "leave";
  if (scope === "all" || scope === "everything") return "read";
  const marked = markedInStore(id);
  if (marked === true) return "read";
  return marked === false ? "leave" : "wait";
}

/**
 * Identifies the gallery for an open lightbox.
 *
 * @param lightbox - The open lightbox element
 * @returns The gallery id, or null when nothing says yet
 */
export function galleryOf(lightbox: Element): string | null {
  const fromPath = currentGalleryImagesId();
  if (fromPath) {
    reader.gallerySource = "path";
    return fromPath;
  }
  if (reader.pageGalleryId) return reader.pageGalleryId;

  // What the activation that opened this lightbox was inside, when it was inside
  // a gallery's card — synchronous, so the takeover happens in this same `step`
  // and Stash's own lightbox is never drawn. See noteCardActivation.
  if (reader.activatedCard) {
    // **One shot.** This answers for the lightbox the activation opened, and only
    // that one: left set, it would decide the gallery of every later lightbox on
    // the page — including one opened from a bare image on a page the path cannot
    // place, where it would pin the reader to a gallery the activation had nothing
    // to do with, fail to read, and leave the takeover off. `noteCardActivation`
    // also clears it on any click or key press that is not inside a card.
    const activated = reader.activatedCard;
    reader.activatedCard = null;
    reader.pageGalleryId = activated.id;
    // The one answer whose lightbox is *not* the list under it: a gallery's card
    // preview is the gallery, fetched in path order. The preview button opens at
    // page 0 of the reader's list, not at whatever image Stash's path sort puts
    // first — a shared image's other file can sort before this gallery's files.
    reader.gallerySource = "card";
    reader.startPlace = activated.preview ? 0 : -1;
    return reader.pageGalleryId;
  }

  const imageSnapshot = openingStandaloneImage(lightbox);
  if (imageSnapshot) {
    const id = imageSourceId(++imageSourceSerial);
    reader.imageSourceSnapshot = imageSnapshot;
    reader.pageGalleryId = id;
    reader.gallerySource = "images";
    const counter = lightboxCounter(lightbox);
    if (counter && counter.total === imageSnapshot.totalCount) {
      reader.startPlace = counter.current - 1;
    } else {
      const shown = carouselImage(lightbox);
      const offset =
        (imageSnapshot.currentPage - 1) * imageSnapshot.itemsPerPage;
      const local = shown ? imageSnapshot.imageIds.indexOf(shown.id) : -1;
      if (local >= 0) reader.startPlace = offset + local;
    }
    return id;
  }

  if (!sceneGalleryViewer()) return null;

  const image = carouselImage(lightbox);
  if (!image) return null;

  // The server's gallery list is cached; the gallery is chosen against the
  // current store and scope, so a store that answers later needs no new query.
  if (reader.galleriesOfImage.has(image.id)) {
    touchRecent(reader.galleriesOfImage, image.id);
    const galleryId = imageGalleryOf(
      reader.galleriesOfImage.get(image.id) || []
    );
    if (!galleryId) return null;
    reader.pageGalleryId = galleryId;
    reader.gallerySource = "image";
    return reader.pageGalleryId;
  }

  askAboutImage(image.id, onImageAnswered);

  return reader.pageGalleryId;
}

/** One answer is in hand; the pass re-reads it from the cache for whichever image is showing */
function onImageAnswered(): void {
  step();
}

/**
 * One pass over the document: is there a lightbox, and is it where it should be?
 *
 * Cheap by construction — a `querySelector` and a string compare in the common
 * case, since this runs on every DOM change in the page. Everything expensive
 * happens once per gallery, in `loadGallery`.
 *
 * @param silent - True to skip the arrival animation when drawing
 */
export function step(silent = false): void {
  // The gallery page's own Chapters tab, which is a different surface with the same
  // chapters — and is on screen exactly when there is *no* lightbox, so it is
  // watched before the lightbox is looked for. See chapters-tab.tsx for what it does
  // and what it will not.
  syncChaptersTab();

  const lightbox = document.querySelector(SELECTOR_LIGHTBOX);
  syncLightboxScrollbar(lightbox);

  if (!lightbox) {
    if (reader.root) closeLightbox();
    return;
  }

  if (lightbox !== reader.root) {
    closeLightbox();
    reader.root = lightbox;
    reader.galleryId = null;
    reader.pageGalleryId = null;
    reader.gallerySource = null;
    reader.imageSourceSnapshot = null;
    reader.shownAt = -1;
    reader.place = -1;
    reader.reinserts = 0;
    reader.abandoned = false;
    reader.logged = false;
    reader.handedFor = null;
    reader.opening = true;
  }

  // Off leaves every lightbox to Stash before asking which gallery it holds.
  if (pluginSettings.readerTakeover === "off") {
    leaveUnmarked(lightbox);
    return;
  }

  if (reader.abandoned) return;

  const wantedId = galleryOf(lightbox);
  if (!wantedId) return;

  const decision = takeoverDecision(wantedId);
  if (decision === "wait") return;
  if (decision === "leave") {
    leaveUnmarked(lightbox);
    return;
  }

  if (reader.failedGallery === wantedId) return;

  // Claimed before anything can be drawn in it.
  //
  // Stash's lightbox opens wearing its own chrome — its own counter, its own idea of
  // which order the pages are in, its own page in the carousel — and what this plugin
  // draws instead waits on a query. So the claiming comes first, the moment the
  // lightbox is known to be one of this gallery's, and the drawing follows when there
  // is something to draw. A lightbox that is empty for the length of a query is an
  // honest one; a flash of pages the reader is not going to be shown is not.
  const galleryPending =
    reader.galleryId !== wantedId || !reader.loaded.has(wantedId);
  claim(lightbox);
  if (galleryPending) applyChromeState(lightbox, null);

  // **Nothing is decided while Stash is still fetching.** A lightbox that is loading
  // has no carousel — Stash replaces the display and the header with a spinner — so
  // the question "which order is this lightbox showing" cannot be answered, and a
  // cached list would be taken on trust without the check that makes it trustworthy:
  // the reader would draw whatever order was in hand, which is how a gallery read
  // earlier from a sorted list stayed in that order on a page that shows path. The
  // observer calls back when the spinner is replaced, and that pass decides. See
  // lightboxIsLoading, gallerySource and orderAgrees.
  if (lightboxIsLoading(lightbox)) return;

  // Read the gallery and hand over its chapters before anything is drawn: the
  // reading mode decides what is shown, not whether the pages are loaded.
  if (galleryPending) {
    loadGallery(wantedId);
    return;
  }

  const gallery = current();
  if (gallery) {
    // Resolve the place before handing over the canonical occurrence list: an
    // Images-tab lightbox opens with deduplicated slides, while the reader draws
    // the canonical list. Reading the carousel afterwards would resolve against
    // the replaced list and could land on the wrong occurrence.
    if (ensurePlace(gallery, lightbox) >= 0) {
      recordListOrigin(gallery, lightbox);
      handOverChapters(lightbox, gallery);
    }
  }

  if (!wanted()) return;

  sync(lightbox, silent);
}

/**
 * Takes the lightbox over before there is anything to put in it.
 *
 * The two classes hide Stash's chrome and its carousel — see the stylesheet — and
 * the loading spinner covers the display while the gallery or its first chunk is
 * pending. That spinner is not put over a drawn page again: the page-level spinners
 * belong to the pages themselves. `deactivate` hands everything back if the answer
 * never comes: the worst case is a reader who waits and then has Stash's own
 * lightbox, not one left with no lightbox at all.
 *
 * @param lightbox - The lightbox to claim
 */
export function claim(lightbox: Element): void {
  lightbox.classList.add(CLASS_ACTIVE, CLASS_TAKEOVER);
  if (!reader.container || !lightbox.contains(reader.container)) {
    showLoading(lightbox);
  }
}

/**
 * Takes the claim back off a lightbox.
 *
 * @param lightbox - The lightbox to unclaim
 */
export function unclaim(lightbox: Element): void {
  lightbox.classList.remove(CLASS_ACTIVE, CLASS_TAKEOVER);
}

/**
 * Whether the reader should be drawing: the takeover scope is on and either
 * applies to every gallery or to a gallery marked as manga.
 *
 * @returns True when the reader should take over the open lightbox
 */
export function wanted(): boolean {
  if (pluginSettings.readerTakeover === "off") return false;

  const id = reader.root ? galleryOf(reader.root) : null;
  return reader.root !== null && id !== null && takeoverDecision(id) === "read";
}

/**
 * Clears the takeover from a lightbox the current scope does not read.
 *
 * A lightbox that is not the reader's current one is only unclaimed, because
 * deactivating acts on the current reader. The current one is deactivated if
 * claimed or drawing, which hands it back to Stash.
 *
 * @param lightbox - The lightbox left to Stash
 */
export function leaveUnmarked(lightbox: Element): void {
  if (reader.root !== lightbox) {
    unclaim(lightbox);
    return;
  }
  if (
    reader.container ||
    lightbox.classList.contains(CLASS_TAKEOVER) ||
    lightbox.classList.contains(CLASS_ACTIVE)
  ) {
    deactivate();
  }
}

/**
 * The pages of the gallery being read, if they are in hand
 *
 * @returns The loaded gallery, or null when it is not in hand
 */
export function current(): MangaReaderGallery | null {
  return reader.galleryId ? reader.loaded.get(reader.galleryId) || null : null;
}

/**
 * A gallery's pages, cut into screens the way the settings in hand say.
 *
 * One place rather than three. The call sites differ only in which gallery they are
 * laying out, and an option written in one of them and forgotten in another is a
 * gallery that reads differently depending on how it was opened.
 *
 * @param pages - The gallery's pages
 * @param base - Global index of the first page in a loaded window
 * @returns The pages laid out into screens
 */
export function laidOut(
  pages: MangaReaderPage[],
  base = 0
): MangaReaderScreen[] {
  const settings = readSettings();
  const evenBase = base % 2 === 0;
  const screens = layout(pages, {
    // The window starts mid-book, so its pairing phase comes from the global
    // parity of its first page rather than from the window's local index 0.
    coverAlone: settings.coverAlone ? evenBase : !evenBase,
    detectSpreads: settings.detectSpreads,
    double: settings.readingMode === "double",
  });
  if (base !== 0) {
    for (const screen of screens) screen.start += base;
  }
  return screens;
}

/**
 * What a gallery's screens were laid out by, as one string.
 *
 * Everything `laidOut` reads, in one value, so that "is this gallery cut the way the
 * settings say" is a comparison rather than a list of flags to keep in step — and so
 * that a setting added to the layout changes the answer without anyone remembering to
 * come back here.
 *
 * @returns The layout-setting values as one comparison string
 */
export function pairingKey(): string {
  const settings = readSettings();
  return [
    settings.readingMode,
    settings.coverAlone,
    settings.detectSpreads,
  ].join("|");
}

/**
 * Whether the lightbox's own counter and slides are showing the captured list page.
 *
 * Filtered-list capture can outlive the Images tab it came from, so the source is
 * checked before it is trusted: the counter must have the captured total and
 * global position, and the carousel must hold the captured page's images in the
 * same order.
 *
 * @param snapshot - The captured list page to verify
 * @param lightbox - The open lightbox
 * @returns True when the lightbox was opened from this list page
 */
function snapshotMatchesLightbox(
  snapshot: StashImageListSnapshot,
  lightbox: Element
): boolean {
  const slides = carouselSlides(lightbox);
  if (!slides || slides.total !== snapshot.imageIds.length) return false;
  if (
    !slides.slides.every((slide) => snapshot.imageIds[slide.at] === slide.id)
  ) {
    return false;
  }
  if (!slides.slides.some((slide) => slide.at === slides.current)) return false;

  const offset = (snapshot.currentPage - 1) * snapshot.itemsPerPage;
  const counter = lightboxCounter(lightbox);
  if (counter) {
    return (
      counter.total === snapshot.totalCount &&
      counter.current === offset + slides.current + 1
    );
  }

  return snapshot.totalCount <= 1;
}

function cancelListPageTimer(): void {
  if (listPageTimer === null) return;
  window.clearTimeout(listPageTimer);
  listPageTimer = null;
  listPageTimerTarget = null;
}

/** Cancels a queued list page change and forgets the page waiting on Stash */
function clearPendingListPage(sync: MangaReaderListSync | null): void {
  if (sync) sync.pendingPage = null;
  cancelListPageTimer();
}

/**
 * Forgets the list page the reader was following and cancels a pending scroll sync.
 */
export function resetListPageSync(): void {
  cancelListPageTimer();
  reader.listSync = null;
  listOriginChecked = false;
}

/**
 * The captured Stash list page a lightbox opened from, when it can follow the reader.
 *
 * Only a list whose total matches the reader's own pages can map a global reader
 * page to a list page. A standalone image list was already validated when its
 * lightbox opened; a gallery Images tab is checked against the lightbox's own
 * carousel and counter.
 */
function listOriginSnapshot(
  gallery: MangaReaderGallery,
  lightbox: Element
): StashImageListSnapshot | null {
  const source = reader.gallerySource;
  if (source !== "images" && source !== "path") return null;
  const snapshot =
    source === "images"
      ? reader.imageSourceSnapshot
      : currentImageListSnapshot(gallery.id);
  if (!snapshot || snapshot.itemsPerPage <= 0) return null;
  if (snapshot.path !== pathNow()) return null;
  if (pageTotal(gallery) !== snapshot.totalCount) return null;
  if (source === "path" && !snapshotMatchesLightbox(snapshot, lightbox)) {
    return null;
  }
  return snapshot;
}

/**
 * Records the Stash list the lightbox opened from, before handing chapters over.
 *
 * Handing over the canonical list replaces Stash's own carousel and counter, so
 * the check against them has to happen first; once recorded, the list stays attached
 * even as later page changes rewrite the carousel.
 */
function recordListOrigin(
  gallery: MangaReaderGallery,
  lightbox: Element
): void {
  if (reader.listSync || listOriginChecked) return;
  listOriginChecked = true;
  const snapshot = listOriginSnapshot(gallery, lightbox);
  if (!snapshot) return;
  reader.listSync = {
    galleryId: gallery.id,
    origin: {
      path: snapshot.path,
      galleryId: snapshot.galleryId,
      itemsPerPage: snapshot.itemsPerPage,
      totalCount: snapshot.totalCount,
    },
    pendingPage: null,
  };
}

function matchingPager(sync: MangaReaderListSync): StashImageListPager | null {
  const pager = currentImageListPager();
  if (!pager || !sameImageListIdentity(sync.origin, pager.snapshot)) {
    return null;
  }
  return pager;
}

function listPageTarget(origin: StashImageListIdentity, place: number): number {
  const pages = Math.max(1, Math.ceil(origin.totalCount / origin.itemsPerPage));
  return Math.min(pages, Math.floor(place / origin.itemsPerPage) + 1);
}

interface ListPageRequest {
  pager: StashImageListPager;
  target: number;
}

function currentListPageRequest(
  sync: MangaReaderListSync
): ListPageRequest | null {
  if (reader.place < 0) return null;
  const pager = matchingPager(sync);
  if (!pager) return null;
  return { pager, target: listPageTarget(sync.origin, reader.place) };
}

function requestListPage(
  sync: MangaReaderListSync,
  lightbox: Element,
  known?: ListPageRequest
): void {
  if (!pluginSettings.syncListPage) {
    clearPendingListPage(sync);
    return;
  }
  if (reader.listSync !== sync || reader.root !== lightbox) return;
  const request = known ?? currentListPageRequest(sync);
  if (!request) {
    clearPendingListPage(sync);
    return;
  }
  const { pager, target } = request;
  if (pager.snapshot.currentPage === target) {
    clearPendingListPage(sync);
    return;
  }
  if (sync.pendingPage === target) return;
  sync.pendingPage = target;
  pager.onChangePage(target);
}

/**
 * Keeps the paged Stash list under the lightbox on the page the reader is in.
 *
 * The lightbox opened from one page of Stash's `ImageList`; once the reader crosses
 * that page's boundary, the list's own page change callback moves Stash to the new
 * page, as Stash's native lightbox does. Screen modes request the page at once;
 * scrolling debounces so passing several boundaries asks only for where it stops.
 *
 * @param gallery - The gallery being read
 * @param lightbox - The open lightbox
 * @param scrolling - Whether the reader is in scrolling mode
 */
export function syncListPage(
  gallery: MangaReaderGallery,
  lightbox: Element,
  scrolling: boolean
): void {
  if (!pluginSettings.syncListPage) {
    clearPendingListPage(reader.listSync);
    return;
  }
  if (reader.galleryId !== gallery.id || reader.place < 0) return;

  const sync = reader.listSync;
  if (!sync || sync.galleryId !== gallery.id) return;

  const request = currentListPageRequest(sync);
  if (!request || request.pager.snapshot.currentPage === request.target) {
    clearPendingListPage(sync);
    return;
  }
  if (sync.pendingPage === request.target) return;
  if (!scrolling) {
    requestListPage(sync, lightbox, request);
    return;
  }
  if (listPageTimerTarget === request.target) return;
  cancelListPageTimer();
  listPageTimerTarget = request.target;
  listPageTimer = window.setTimeout(() => {
    listPageTimer = null;
    listPageTimerTarget = null;
    requestListPage(sync, lightbox);
  }, LIST_PAGE_SYNC_MS);
}

interface GalleryLoad {
  /** The gallery being loaded. */
  id: string;
  /** The lightbox that asked for it. */
  lightbox: Element;
  /** The order the list is expected in. */
  requestedOrder: MangaReaderOrder;
  /** Identity of a filtered list, when the load is for one. */
  filterKey?: string;
  /** Performs the read and returns its answer and actual order. */
  read: () => Promise<{ answer: GalleryAnswer; order: MangaReaderOrder }>;
  /** Failure description used in the console error. */
  failure: string;
}

/** Whether the pending read belongs to this gallery and lightbox pair */
function pendingIs(id: string, lightbox: Element): boolean {
  return (
    reader.pending !== null &&
    reader.pending.id === id &&
    reader.pending.lightbox === lightbox
  );
}

/** Clears the pending read only when it is still this gallery and lightbox */
function clearPending(id: string, lightbox: Element): void {
  if (pendingIs(id, lightbox)) reader.pending = null;
}

/**
 * Hands a lightbox back to Stash after its gallery read fails.
 *
 * @param lightbox - The lightbox whose read failed
 * @param id - Gallery id to mark failed for this lightbox
 * @param message - Console message prefix
 * @param error - Failure that ended the read
 */
export function failGallery(
  lightbox: Element,
  id: string,
  message: string,
  error: unknown
): void {
  if (reader.root !== lightbox || reader.failedGallery === id) return;
  console.error(message, error);
  reader.failedGallery = id;
  deactivate();
}

/**
 * Runs one gallery read and commits its answer to the reader.
 *
 * Both the full-gallery read and the filtered-list read share the one-read-per-
 * opening guard, stale-answer checks and failure cleanup through this helper.
 *
 * @param load - The read request and its metadata
 */
function startGalleryLoad(load: GalleryLoad): void {
  const { id, lightbox } = load;
  reader.pending = { id, lightbox };

  load
    .read()
    .then(({ answer, order }) => {
      // Another opening was asked for while this was in flight: its answer is the
      // one that matters, and this one must not be drawn over it. Matching the
      // lightbox as well as the gallery is what keeps an old answer from consuming
      // and so silencing a new read for the same gallery.
      if (!pendingIs(id, lightbox)) return;
      reader.pending = null;

      // The lightbox can have been closed or another opened while that was in
      // flight, and an answer for the previous one must not be drawn over this one.
      if (reader.root !== lightbox) return;

      remember(
        id,
        galleryFrom(id, answer, order, load.requestedOrder, load.filterKey)
      );

      reader.galleryId = id;
      reader.failedGallery = null;
      reader.shownAt = -1;
      reader.place = -1;
      step();
    })
    .catch((e) => {
      clearPending(id, lightbox);
      // A failure for a lightbox that is gone must not turn the new one off.
      failGallery(
        lightbox,
        id,
        "[mangaReader] " + load.failure + ", turning the spread view off:",
        e
      );
    });
}

/**
 * Asks Stash for the gallery's pages, unless they are already in hand.
 *
 * @param id - The gallery id to load
 */
export function loadGallery(id: string): void {
  const forLightbox = reader.root;
  if (isImageSourceId(id)) {
    const snapshot = reader.imageSourceSnapshot;
    if (!forLightbox || !snapshot) {
      if (forLightbox) reader.failedGallery = id;
      return;
    }
    remember(id, imageSourceGallery(id, snapshot));
    reader.galleryId = id;
    reader.failedGallery = null;
    reader.shownAt = -1;
    reader.place = -1;
    step();
    return;
  }
  // One read per opening: a second pass over the same lightbox drops the ask. A
  // *different* lightbox asking for the same gallery is a new opening, so its read
  // must start even while the old one is still out.
  if (forLightbox && pendingIs(id, forLightbox)) return;

  const already = reader.loaded.get(id);
  const paged = pluginSettings.galleryLoading === "paged";
  const physicalMode = chapterManagementActiveFor(id);
  const sizeOk = (candidate: MangaReaderGallery, size: number): boolean =>
    !paged || candidate.paging?.chunkSize === size;
  let sizePromise: Promise<number> | null = null;
  const pageSize = (): Promise<number> => {
    if (!sizePromise) sizePromise = galleryPageSize(id);
    return sizePromise;
  };
  // **The list Stash itself would ask for, which depends on where the lightbox came
  // from.** A gallery card's preview belongs to the gallery and is path whatever the
  // galleries list is sorted by. Stash's own `useGalleriesLightbox` asks for
  // `sort: "path"` outright, and the address bar there describes the galleries, not
  // the images. Every other entry point holds the list under it, and the address bar
  // is that list's sort and filter state. Read here rather than remembered: opening
  // another gallery, or the same one after changing the list's sort, is a different
  // order. See gallerySource, and lightboxOrder, whose answer orderAgrees still checks.
  const source = reader.gallerySource;
  const requested = reader.openingCanonical;
  const shownImage =
    forLightbox && requested ? carouselImage(forLightbox) : null;
  const canonicalOpening =
    requested !== null &&
    requested.galleryId === id &&
    requested.imageId === shownImage?.id;
  reader.openingCanonical = null;

  if (forLightbox && !canonicalOpening) {
    const filtered = filteredQueryFor(id);
    if (filtered && snapshotMatchesLightbox(filtered.snapshot, forLightbox)) {
      const filteredChunkSize = snapshotPageSize(filtered.snapshot);
      if (
        already &&
        already.filterKey === filtered.key &&
        !!already.paging === paged &&
        sizeOk(already, filteredChunkSize) &&
        orderAgrees(already, forLightbox)
      ) {
        reader.galleryId = id;
        reader.shownAt = -1;
        step();
        return;
      }
      if (already) reader.loaded.delete(id);
      startGalleryLoad({
        id,
        lightbox: forLightbox,
        requestedOrder: filtered.order,
        filterKey: filtered.key,
        read: async () => ({
          answer: paged
            ? await fetchFilteredGalleryPaged(
                id,
                filtered.findFilter,
                filtered.imageFilter,
                filteredChunkSize
              )
            : await fetchFilteredGallery(
                id,
                filtered.findFilter,
                filtered.imageFilter
              ),
          order: filtered.order,
        }),
        failure: "could not read this filtered gallery's pages",
      });
      return;
    }
  }

  const order: MangaReaderOrder =
    canonicalOpening || source === "card"
      ? pathOrder()
      : lightboxOrder(window.location.search);
  const canonical =
    canonicalOpening ||
    source === "card" ||
    (!lightboxIsFiltered(window.location.search) && isPathAscending(order));

  // **A cached list is only good for the list the lightbox is showing.** It was
  // read for one order and one identity kind; opening the same gallery from
  // another list or under a filter is another list. Checking it here is also what
  // keeps a list that was read wrongly once from staying wrong for the session.
  const baseCacheOk = (candidate: MangaReaderGallery): boolean =>
    !candidate.filterKey &&
    !!candidate.paging === paged &&
    candidate.canonical === canonical &&
    candidate.physicalMode === physicalMode &&
    candidate.requestedOrder.sort === order.sort &&
    candidate.requestedOrder.direction === order.direction &&
    (!forLightbox || orderAgrees(candidate, forLightbox));
  const activateCached = (): void => {
    reader.galleryId = id;
    reader.shownAt = -1;
    step();
    // The list in hand may be older than the gallery it describes: a page list is
    // kept for the session, and deleting or adding an image announces itself to
    // nobody here. Ask the count — the cheapest question that notices — and read
    // the pages again only if it has moved. See revalidate.
    revalidate(id);
  };
  const beginLoad = (lightbox: Element): void => {
    startGalleryLoad({
      id,
      lightbox,
      requestedOrder: order,
      read: async () => {
        if (!paged) return loadPages(id, order, lightbox, canonical);
        const chunkSize = await pageSize();
        return loadPages(
          id,
          order,
          lightbox,
          canonical,
          (galleryId, sorted, canonicalRead) =>
            fetchGalleryPaged(galleryId, sorted, canonicalRead, chunkSize)
        );
      },
      failure: "could not read this gallery's pages",
    });
  };

  if (already && baseCacheOk(already)) {
    if (!forLightbox || !paged) {
      activateCached();
      return;
    }
    const knownSize = knownGalleryPageSize(id);
    if (knownSize === null) {
      const lightbox = forLightbox;
      reader.pending = { id, lightbox };
      void pageSize()
        .then((size) => {
          if (!pendingIs(id, lightbox)) return;
          reader.pending = null;
          if (reader.root !== lightbox) return;
          const current = reader.loaded.get(id);
          if (current && baseCacheOk(current) && sizeOk(current, size)) {
            activateCached();
            return;
          }
          if (current) reader.loaded.delete(id);
          beginLoad(lightbox);
        })
        .catch((error: unknown) => {
          clearPending(id, lightbox);
          console.error(
            "[mangaReader] could not check the gallery page size:",
            error
          );
        });
      return;
    }
    if (sizeOk(already, knownSize)) {
      activateCached();
      return;
    }
    sizePromise = Promise.resolve(knownSize);
  }

  if (already) reader.loaded.delete(id);

  if (!forLightbox) return;
  beginLoad(forLightbox);
}

function snapshotPageSize(snapshot: StashImageListSnapshot): number {
  return snapshot.itemsPerPage > 0 ? snapshot.itemsPerPage : DEFAULT_PAGE_SIZE;
}

function knownGalleryPageSize(galleryId: string): number | null {
  if (currentGalleryImagesId() !== galleryId) return null;
  const snapshot = currentImageListSnapshot(galleryId);
  return snapshot && snapshot.itemsPerPage > 0 ? snapshot.itemsPerPage : null;
}

async function galleryPageSize(galleryId: string): Promise<number> {
  return knownGalleryPageSize(galleryId) ?? fetchGalleryDefaultPageSize();
}

function imageSourceGallery(
  id: string,
  snapshot: StashImageListSnapshot
): MangaReaderGallery {
  const rows = snapshot.imageItems as Parameters<
    typeof pagesFromGalleryImages
  >[0];
  const pages = pagesFromGalleryImages(rows);
  const images = lightboxImagesFromGalleryImages(rows, "", undefined);
  const chunkSize = snapshotPageSize(snapshot);
  const chunk = Math.max(0, snapshot.currentPage - 1);
  const query = pagedQueryFor(snapshot, snapshot.currentPage);
  const paging = {
    chunkSize,
    total: snapshot.totalCount,
    complete: false,
    loaded: new Set<number>([chunk]),
    loading: new Map<number, Promise<boolean>>(),
    target: chunk,
    fetchChunk: async (target: number) => {
      const variables = pagedQueryFor(snapshot, target + 1);
      if (!variables) {
        throw new Error("[mangaReader] no filter for this image list");
      }
      return fetchImagesPage(variables.findFilter, variables.imageFilter);
    },
  };
  const base = chunk * chunkSize;
  const order = query?.order ?? pathOrder();
  return {
    id,
    pages,
    images,
    order,
    requestedOrder: order,
    canonical: false,
    physicalMode: false,
    pairedWith: pairingKey(),
    screens: laidOut(pages, base),
    chapters: [],
    base,
    paging,
  };
}

/**
 * The gallery the reader draws from, out of an answer from Stash.
 *
 * One place rather than two: the first read and a re-read (see refresh) have to
 * build exactly the same thing, or one of them would be missing a chapter, a
 * pairing, or the layout the settings in hand ask for.
 *
 * @param id - The gallery id
 * @param answer - Stash's answer with the gallery's pages and chapters
 * @param order - The order the pages were read in
 * @param requestedOrder - The order originally asked of Stash
 * @param filterKey - Identity of the filtered list, when the read is for one
 * @returns The reader's gallery
 */
export function galleryFrom(
  id: string,
  answer: GalleryAnswer,
  order: MangaReaderOrder,
  requestedOrder: MangaReaderOrder,
  filterKey?: string
): MangaReaderGallery {
  return {
    id,
    pages: answer.pages,
    images: answer.images,
    // The order these pages were read in, kept because a re-read has to be in the
    // same one: `refresh` corrects membership, and asking again in whatever the
    // address bar says at that moment would be a different list.
    order,
    requestedOrder,
    canonical: answer.canonical,
    physicalMode: filterKey ? false : chapterManagementActiveFor(id),
    ...(filterKey ? { filterKey } : {}),
    pairedWith: pairingKey(),
    screens: laidOut(answer.pages),
    chapters: placeForGallery(
      answer.canonical,
      answer.pages,
      chaptersOf(answer)
    ),
    fileScope: answer.fileScope,
    fileTotal: answer.fileTotal,
    ...(answer.paging ? { paging: answer.paging } : {}),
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
 *
 * @param id - The cached gallery id to check
 */
export function revalidate(id: string): void {
  const cached = reader.loaded.get(id);
  // A filtered list's page count is the filtered count, not the gallery's image
  // count, so the gallery count cannot validate it. Its cache entry is matched by
  // filter identity on opening instead.
  if (cached?.filterKey) return;
  if (reader.counting.has(id)) return;
  reader.counting.add(id);

  // The question follows the list: physical pages are revalidated by the file
  // count, where the deduped list is revalidated by the image count. A duplicate
  // occurrence added or removed changes the first and not the second.
  const total = cached ? pageTotal(cached) : -1;
  const asked = cached?.fileScope
    ? fetchGalleryFileCount(id, cached.fileScope).then((count) =>
        count === null ? null : { count, was: cached.fileTotal ?? total }
      )
    : fetchImageCount(id).then((count) =>
        count === null ? null : { count, was: total }
      );

  asked
    .then((answer) => {
      reader.counting.delete(id);
      if (!answer || answer.count === answer.was) return;

      refresh(id);
    })
    .catch(() => {
      reader.counting.delete(id);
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
 *
 * @param id - The cached gallery id to re-read
 */
export function refresh(id: string): void {
  const forLightbox = reader.root;
  if (!forLightbox || reader.galleryId !== id) return;

  const old = reader.loaded.get(id);
  if (!old) return;
  // A filtered list is refetched by its own query on the next opening, not
  // re-read through the full-gallery query this refresh uses. A windowed image
  // list has no gallery query to re-read it with either.
  if (old.filterKey || isWindowed(old)) return;
  const seq = ++reader.refreshing;

  // `fetchGallery` rather than `loadPages`: the pairing checks there ask whether
  // the carousel is showing this list, and a page deleted while the reader is on it
  // is exactly an image that is on screen and not in the answer. That question
  // belongs to the first read; a re-read is correcting membership, **in the order
  // this opening already uses** — asking again in whatever the address bar says now
  // would be a different list, drawn under a reader who is halfway through this one.
  const order = old.order;
  const canonical = old.canonical;
  const read = old.paging
    ? fetchGalleryPaged(id, order, canonical, old.paging.chunkSize)
    : fetchGallery(id, order, canonical);

  read
    .then((answer) => {
      // A newer re-read, or a lightbox that closed or changed while this one was
      // out: its answer is not this one's to apply.
      if (seq !== reader.refreshing) return;
      if (reader.root !== forLightbox || reader.galleryId !== id) return;

      const was = reader.place;
      const wasId = was >= 0 ? pageAt(old, was)?.id : undefined;

      remember(id, galleryFrom(id, answer, order, old.requestedOrder));

      if (was >= 0) {
        const at = nextIndex(answer.pages, wasId);
        reader.place = at >= 0 ? at : Math.min(was, answer.pages.length - 1);
      }

      // The same screen index can hold different pages now — the one the reader was
      // on may be gone — so the screen is drawn again even when the place did not
      // change. This is a refresh rather than a turn, so it skips arrival animation.
      reader.shownAt = -1;
      step(true);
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

/**
 * Where an image sits in a list of pages, or -1 when it is in none of them.
 *
 * @param pages - The pages to search
 * @param id - The image or file id to find, if known
 * @param base - Global index of the first page in the list
 * @returns The index of the page, or -1
 */
export function nextIndex(
  pages: MangaReaderPage[],
  id: string | undefined,
  base = 0
): number {
  if (!id) return -1;

  for (let i = 0; i < pages.length; i++) {
    if (pages[i].id === id) return base + i;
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
  lightbox: Element,
  canonical: boolean,
  read: (
    galleryId: string,
    sorted: MangaReaderOrder,
    canonicalList: boolean
  ) => Promise<GalleryAnswer> = fetchGallery
): Promise<{ answer: GalleryAnswer; order: MangaReaderOrder }> {
  const answer = await read(id, order, canonical);

  // Where the reader is, found by *which image* the lightbox is showing rather than by
  // counting to it: the carousel says what its current image is, and this plugin's
  // pages say where that image is in the list it fetched. No assumption about the
  // order stands between the two — the same image is the same image in any order.
  //
  // A carousel that cannot be read concludes nothing, and the list stands as fetched.
  const shown = carouselImage(lightbox);
  if (!shown) return { answer, order };

  if (!answer.pages.some((page) => pageImageId(page) === shown.id)) {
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
  const byPath = pathOrder();
  if (isPathAscending(order)) {
    // Already path and still not what the lightbox is holding: there is no other
    // order left to ask for, so this one is drawn. A lightbox half a list in some
    // order this plugin cannot name is still better served by the reader than by
    // being handed back — see the note above.
    return { answer, order };
  }

  // The second answer is not checked again: it is the last order there is, and the
  // reader draws it whether or not the carousel agrees. It stays projected when the
  // opening was projected, so a non-path list still hides chapters.
  const again = await read(id, byPath, canonical);
  return { answer: again, order: byPath };
}

/**
 * Whether a list is the one the carousel is showing, **in order**.
 *
 * The two neighbouring slides are what makes this a question about order rather
 * than about membership: Stash draws the current slide and one either side of it,
 * so a list that has the right images at the wrong places disagrees at one of them.
 *
 * When the carousel holds the whole list, each slide must be at its own index, so a
 * list in another order is rejected before its first page. A carousel showing one
 * page or a filtered subset has local indices instead: its slide sequence is a
 * contiguous slice for a page and an ordered subsequence for a filter, so a partial
 * carousel agrees when all its slides appear in order in the list.
 *
 * Physical pages are the exception, and not a gap: they are file *occurrences* of
 * images, so the two lists are not index for index the same once an image repeats,
 * and their order is not a guess at all — it is the server's own path order, which
 * is what Stash's lightbox is in too. See gallery-files.ts.
 *
 * A carousel that cannot be read answers yes: the check exists to catch a list the
 * lightbox is not showing, and a reader that cannot tell is not entitled to
 * conclude against the list it has.
 *
 * @param list - The gallery's pages and optional file scope
 * @param lightbox - The lightbox whose carousel is read
 * @returns True when the carousel agrees with the list's order
 */
export function orderAgrees(
  list: { pages: MangaReaderPage[]; fileScope?: GalleryFileScope },
  lightbox: Element
): boolean {
  if (list.fileScope) return true;

  const read = carouselSlides(lightbox);
  if (!read) return true;
  const { slides, total } = read;

  if (total === list.pages.length) {
    return slides.every((slide) => {
      const page = list.pages[slide.at];
      return page !== undefined && pageImageId(page) === slide.id;
    });
  }
  if (total > list.pages.length) return false;

  let next = 0;
  for (const page of list.pages) {
    if (pageImageId(page) === slides[next].id) next += 1;
    if (next === slides.length) return true;
  }
  return false;
}

/**
 * Chapters placed for a gallery, or none when its list is projected.
 *
 * @param canonical - Whether the page list is the gallery's canonical one
 * @param pages - The gallery's pages
 * @param chapters - The chapters to place
 * @returns The placed chapters, or an empty list when projected
 */
export function placeForGallery(
  canonical: boolean,
  pages: MangaReaderPage[],
  chapters: MangaReaderChapter[]
): MangaReaderPlacedChapter[] {
  return canonical ? placeChapters(chapters, pages) : [];
}

/**
 * Resolves the reader's place once per lightbox from what Stash is showing.
 *
 * @param gallery - The gallery being read
 * @param lightbox - The open lightbox element
 * @returns The resolved page index, or -1
 */
export function ensurePlace(
  gallery: MangaReaderGallery,
  lightbox: Element
): number {
  if (reader.place >= 0) return reader.place;

  const start = reader.startPlace;
  reader.startPlace = -1;
  reader.place =
    start >= 0 && start < pageTotal(gallery)
      ? start
      : placeOf(gallery, lightbox);
  return reader.place;
}

/**
 * Where the image the lightbox is showing sits in a gallery's pages, or -1.
 *
 * @param gallery - The gallery being read
 * @param lightbox - The open lightbox element
 * @returns The page index of the shown image, or -1
 */
export function placeOf(
  gallery: MangaReaderGallery,
  lightbox: Element
): number {
  const shown = carouselImage(lightbox);
  if (!shown) return -1;

  const base = pageBase(gallery);
  // The handed-over list carries the occurrence in the URL's fragment, so a
  // physical page is found exactly even when its image appears several times.
  if (shown.fileId) {
    for (let i = 0; i < gallery.pages.length; i++) {
      if (gallery.pages[i].id === shown.fileId) return base + i;
    }
  }

  for (let i = 0; i < gallery.pages.length; i++) {
    // Otherwise the carousel names an image, and the first occurrence of it is
    // where a lightbox opened by Stash lands.
    if (pageImageId(gallery.pages[i]) === shown.id) return base + i;
  }

  return -1;
}

/**
 * Caches a loaded gallery in the bounded LRU.
 *
 * @param id - The gallery id
 * @param gallery - The loaded gallery to cache
 */
export function remember(id: string, gallery: MangaReaderGallery): void {
  rememberRecent(reader.loaded, id, gallery, CACHE_LIMIT);
}

/**
 * Asks which galleries an image is in, once per image.
 *
 * `whenAnswered` runs when the answer is in hand, and immediately when it already
 * was. Callers asking while the question is still out join the wait rather than
 * dropping out: the prefetch on pointerdown asks first, and the lightbox asks again
 * a moment later. The server's gallery ids stay cached for the session; the marked
 * gallery is chosen against the current store when read, so a late store answer
 * needs no further query.
 *
 * @param imageId - The image to look up
 * @param whenAnswered - Called once the answer is in hand
 */
export function askAboutImage(
  imageId: string,
  whenAnswered?: () => void
): void {
  if (reader.galleriesOfImage.has(imageId)) {
    touchRecent(reader.galleriesOfImage, imageId);
    whenAnswered?.();
    return;
  }

  const waiting = reader.imageWaiters[imageId];
  if (waiting) {
    if (whenAnswered && !waiting.includes(whenAnswered)) {
      waiting.push(whenAnswered);
    }
    return;
  }

  reader.imageWaiters[imageId] = whenAnswered ? [whenAnswered] : [];
  imageGalleryIds(imageId).then(
    (galleryIds) => {
      rememberRecent(
        reader.galleriesOfImage,
        imageId,
        galleryIds ?? [],
        IMAGE_GALLERY_LIMIT
      );

      const waiting = reader.imageWaiters[imageId];
      delete reader.imageWaiters[imageId];
      for (const callback of waiting) {
        try {
          callback();
        } catch (e) {
          console.error("[mangaReader] a gallery lookup callback failed:", e);
        }
      }
    },
    (e: unknown) => {
      // A question that could not be asked is one worth asking again — the reader
      // gets Stash's own lightbox in the meantime.
      delete reader.imageWaiters[imageId];
      console.error(
        "[mangaReader] could not ask which gallery this image is in:",
        e
      );
    }
  );
}

/**
 * Hands the lightbox the list the reader is drawing from; how it is sent lives in
 * bridge.ts (`LightboxBridge.open`).
 *
 * **Only once per lightbox, gallery and image list**, and only when a bridge is
 * mounted to receive it.
 *
 * @param lightbox - The lightbox receiving the reader
 * @param gallery - The gallery being handed over
 */
export function handOverChapters(
  lightbox: Element,
  gallery: MangaReaderGallery
): void {
  if (!bridged() || gallery.paging) return;
  if (
    reader.handedFor?.lightbox === lightbox &&
    reader.handedFor.gallery === gallery.id &&
    reader.handedFor.images === gallery.images
  )
    return;

  reader.handedFor = {
    lightbox,
    gallery: gallery.id,
    images: gallery.images,
  };
  openReader({
    images: gallery.images,
    totalCount: gallery.images.length,
    at: Math.max(reader.place, 0),
  });
}
