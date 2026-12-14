/** Gallery lookup, loading, revalidation and the per-pass decision in the reader. */
import { CHAPTER_FIELD_NAME, pickField } from "@/core/fields";
import { fetchGalleryFileCount } from "@/core/gallery-files";
import { settings as pluginSettings } from "@/core/settings";
import { markedInStore } from "@/core/store-bridge";
import { syncChaptersTab } from "@/features/chapters/chapters-tab";
import {
  type MangaReaderChapter,
  chaptersFromStash,
  placeChapters,
  readChapters,
  toFileChapters,
} from "@/features/chapters/chapters";
import { bridged, takeOver } from "./stash/bridge";
import { layout } from "./layout/spreads";
import {
  type GalleryAnswer,
  SELECTOR_LIGHTBOX,
  carouselImage,
  carouselSlides,
  fetchGallery,
  fetchImageCount,
  galleryIdFromPath,
  galleryIdOfImage,
  lightboxIsLoading,
  lightboxOrder,
} from "./stash/stash-lightbox";
import type { MangaReaderOrder } from "./types";
import type { MangaReaderGallery } from "./types";
import type { MangaReaderPage, MangaReaderScreen } from "./layout/spreads";
import type { GalleryFileScope } from "@/core/gallery-files";
import { reader } from "./takeover-state";
import { CLASS_ACTIVE, CLASS_TAKEOVER } from "./takeover";
import { closeLightbox, deactivate, sync } from "./takeover-render";

const CACHE_LIMIT = 8;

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
export function galleryOf(lightbox: Element): string | null {
  const fromPath = galleryIdFromPath(window.location.pathname);
  if (fromPath) {
    reader.gallerySource = "path";
    return fromPath;
  }
  if (reader.pageGalleryId) return reader.pageGalleryId;

  // What the click that opened this lightbox was inside, when it was inside a
  // gallery's card — synchronous, so the takeover happens in this same `step` and
  // Stash's own lightbox is never drawn. See noteClickedCard.
  if (reader.clickedGalleryId) {
    // **One shot.** This answers for the lightbox the click opened, and only that
    // one: left set, it would decide the gallery of every later lightbox on the
    // page — including one opened from a bare image on a page the path cannot
    // place, where it would pin the reader to a gallery the click had nothing to
    // do with, fail to read, and leave the takeover off. `noteClickedCard` also
    // clears it on any click that is not inside a card.
    const clicked = reader.clickedGalleryId;
    reader.clickedGalleryId = null;
    reader.pageGalleryId = clicked;
    // The one answer whose lightbox is *not* the list under it: a gallery's card
    // preview is the gallery, fetched in path order. See gallerySource.
    reader.gallerySource = "card";
    return reader.pageGalleryId;
  }

  const image = carouselImage(lightbox);
  if (!image) return null;

  // Answered already — by the prefetch, or by an earlier lightbox on this image —
  // which is the case that makes the takeover happen in this same `step`.
  if (image.id in reader.galleriesOfImage) {
    reader.pageGalleryId = reader.galleriesOfImage[image.id];
    reader.gallerySource = "image";
    return reader.pageGalleryId;
  }

  askAboutImage(image.id, () => {
    // **The answer is for the lightbox that asked.** It can land after that one is
    // closed and another is open, and `pageGalleryId` is module-wide: applying it
    // then would pin the new lightbox to this one's gallery, and because
    // `galleryOf` checks `pageGalleryId` first, it would never ask about its own
    // image. The cached answer is still kept per image, so the next lightbox on
    // this image gets it synchronously.
    if (reader.root !== lightbox) return;

    reader.pageGalleryId = reader.galleriesOfImage[image.id];
    reader.gallerySource = "image";
    // The answer moved what this lightbox is, so everything downstream has to be
    // looked at again — the chapters, the takeover, the drawing.
    if (reader.root) step();
  });

  return reader.pageGalleryId;
}

/**
 * One pass over the document: is there a lightbox, and is it where it should be?
 *
 * Cheap by construction — a `querySelector` and a string compare in the common
 * case, since this runs on every DOM change in the page. Everything expensive
 * happens once per gallery, in `loadGallery`.
 */
export function step(): void {
  // The gallery page's own Chapters tab, which is a different surface with the same
  // chapters — and is on screen exactly when there is *no* lightbox, so it is
  // watched before the lightbox is looked for. See chapters-tab.tsx for what it does
  // and what it will not.
  syncChaptersTab();

  const lightbox = document.querySelector(SELECTOR_LIGHTBOX);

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
    reader.shownAt = -1;
    reader.place = -1;
    reader.reinsers = 0;
    reader.logged = false;
    reader.handedFor = null;
  }

  const wantedId = galleryOf(lightbox);
  if (!wantedId) return;

  // **Manga first, and nothing of this plugin's anywhere else.** The mark is what
  // says a gallery is this plugin's business, and the store knows it without asking —
  // see markedInStore. An unmarked gallery gets no switch in its lightbox, no
  // chapters in its tab, and nothing drawn over it; a gallery the store has not
  // answered for yet gets nothing either, and is looked at again when it does.
  const marked = markedInStore(wantedId);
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
  if (!pluginSettings.readerTakeover) {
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
  if (reader.galleryId !== wantedId || !reader.loaded.has(wantedId)) {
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
export function claim(lightbox: Element): void {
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
export function wanted(): boolean {
  // The one switch that turns *this half* off, asked wherever this half is about to do
  // something: reading a gallery is the whole of what it does, and off means Stash's own
  // lightbox, drawn by Stash, with nothing of this half's added to it — while the mark,
  // the fields, the panels and the badges all stay exactly as they were.
  if (!pluginSettings.readerTakeover) return false;

  const id = reader.root ? galleryOf(reader.root) : null;
  return reader.root !== null && id !== null && markedInStore(id) === true;
}

/**
 * Takes this plugin's switch back out of a lightbox on a gallery that is not manga.
 *
 * Rare but worth having: the mark can be removed from a gallery whose lightbox is
 * open, and the switch is the one thing of ours that is *added* rather than drawn —
 * a container is taken away by deactivating, and this is the same errand for a menu
 * entry.
 */
export function leaveUnmarked(lightbox: Element): void {
  if (reader.container || reader.root !== lightbox) deactivate();
}

/** The pages of the gallery being read, if they are in hand */
export function current(): MangaReaderGallery | null {
  return reader.galleryId ? reader.loaded.get(reader.galleryId) || null : null;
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
export function laidOut(pages: MangaReaderPage[]): MangaReaderScreen[] {
  return layout(pages, {
    coverAlone: reader.settings.coverAlone,
    detectSpreads: reader.settings.detectSpreads,
    // The setting is a yes or no; the layout's own word for it is a page count.
    offset: reader.settings.offset ? 1 : 0,
    double: reader.settings.readingMode === "double",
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
export function pairingKey(): string {
  return [
    reader.settings.readingMode,
    reader.settings.coverAlone,
    reader.settings.detectSpreads,
    reader.settings.offset,
  ].join("|");
}

/** Asks Stash for the gallery's pages, unless they are already in hand */
export function loadGallery(id: string): void {
  const forLightbox = reader.root;
  const already = reader.loaded.get(id);
  // **A cached list is only good in the order the lightbox is showing.** It was
  // read for one list — one sort, one page of a gallery somebody opened from
  // somewhere else — and the same gallery opened from another list is another
  // order, drawn from the same pages. Checking it here is also what keeps a list
  // that was read wrongly once from staying wrong for the whole session: this is
  // the only place a cached gallery is taken out again.
  if (already && (!forLightbox || orderAgrees(already, forLightbox))) {
    reader.galleryId = id;
    reader.shownAt = -1;
    step();

    // The list in hand may be older than the gallery it describes: a page list is
    // kept for the session, and deleting or adding an image announces itself to
    // nobody here. Ask the count — the cheapest question that notices — and read
    // the pages again only if it has moved. See revalidate.
    revalidate(id);
    return;
  }

  if (already) reader.loaded.delete(id);

  if (!forLightbox) return;
  // One read per opening: a second pass over the same lightbox drops the ask. A
  // *different* lightbox asking for the same gallery is a new opening — its read
  // must start even while the old one is still out.
  if (reader.pending?.id === id && reader.pending.lightbox === forLightbox)
    return;
  reader.pending = { id, lightbox: forLightbox };

  // **The order Stash itself would ask for, which depends on where the lightbox came
  // from.** A gallery card's preview belongs to the gallery and is path whatever the
  // galleries list is sorted by — Stash's own `useGalleriesLightbox` asks for
  // `sort: "path"` outright, and the address bar there describes the galleries, not
  // the images. Every other entry point holds the list under it, and the address bar
  // is that list's sort. Read here rather than remembered: opening another gallery,
  // or the same one after changing the list's sort, is a different order. See
  // gallerySource, and lightboxOrder, whose answer orderAgrees still checks.
  const order: MangaReaderOrder =
    reader.gallerySource === "card"
      ? { sort: "path", direction: "ASC" }
      : lightboxOrder(window.location.search);
  loadPages(id, order, forLightbox)
    .then(({ answer, order }) => {
      // Another opening was asked for while this was in flight: its answer is the
      // one that matters, and this one must not be drawn over it. Matching the
      // lightbox as well as the gallery is what keeps an old answer from consuming
      // — and so silencing — a new read for the same gallery.
      if (
        !reader.pending ||
        reader.pending.id !== id ||
        reader.pending.lightbox !== forLightbox
      ) {
        return;
      }
      reader.pending = null;

      // The lightbox can have been closed — or another opened — while that was in
      // flight, and an answer for the previous one must not be drawn over this one.
      if (reader.root !== forLightbox) return;

      const gallery = galleryFrom(id, answer, order);
      remember(id, gallery);

      reader.galleryId = id;
      reader.shownAt = -1;
      reader.place = -1;
      step();
    })
    .catch((e) => {
      if (
        reader.pending &&
        reader.pending.id === id &&
        reader.pending.lightbox === forLightbox
      ) {
        reader.pending = null;
      }
      // A failure for a lightbox that is gone must not turn the new one off.
      if (reader.root !== forLightbox) return;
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
export function galleryFrom(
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
export function revalidate(id: string): void {
  if (reader.counting === id) return;
  reader.counting = id;

  const cached = reader.loaded.get(id);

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
      if (reader.counting === id) reader.counting = null;
      if (!answer || answer.count === answer.was) return;

      refresh(id);
    })
    .catch(() => {
      if (reader.counting === id) reader.counting = null;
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
export function refresh(id: string): void {
  const forLightbox = reader.root;
  if (!forLightbox || reader.galleryId !== id) return;

  const seq = ++reader.refreshing;

  const old = reader.loaded.get(id);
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
      if (seq !== reader.refreshing) return;
      if (reader.root !== forLightbox || reader.galleryId !== id) return;

      const was = reader.place;
      const wasId = was >= 0 ? old.pages[was]?.id : undefined;

      remember(id, galleryFrom(id, answer, order));

      if (was >= 0) {
        const at = nextIndex(answer.pages, wasId);
        reader.place = at >= 0 ? at : Math.min(was, answer.pages.length - 1);
      }

      // The same screen index can hold different pages now — the one the reader was
      // on may be gone — so the screen is drawn again even when the place did not
      // change.
      reader.shownAt = -1;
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
export function nextIndex(
  pages: MangaReaderPage[],
  id: string | undefined
): number {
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
export function orderAgrees(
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
export function placeOf(
  gallery: MangaReaderGallery,
  lightbox: Element
): number {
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
 * chapters-import.ts for the write and chapters-tab.tsx for the button.
 *
 * Stash's numbers count in path order, so they are translated against the ids
 * fetched in that order. When the pages on screen *are* that order — every entry
 * but a sorted list — those ids were not asked for twice; see fetchGallery.
 */
export function chaptersOf(answer: GalleryAnswer): MangaReaderChapter[] {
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
    pickField(answer.customFields, CHAPTER_FIELD_NAME) || null,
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

export function remember(id: string, gallery: MangaReaderGallery): void {
  reader.loaded.delete(id);
  reader.loaded.set(id, gallery);

  while (reader.loaded.size > CACHE_LIMIT) {
    const oldest = reader.loaded.keys().next();
    if (oldest.done) break;
    reader.loaded.delete(oldest.value);
  }
}

/**
 * Asks which of this plugin's galleries an image is in, once per image.
 *
 * `whenAnswered` runs when the answer is in hand, and immediately when it already
 * was. The question is never asked twice: `askedAboutImage` stays set even after an
 * answer of "none of yours", which is what keeps a page of images from becoming a
 * query per hover, per click and per observer callback.
 */
export function askAboutImage(imageId: string, whenAnswered: () => void): void {
  if (reader.askedAboutImage[imageId]) {
    if (imageId in reader.galleriesOfImage) whenAnswered();
    return;
  }

  reader.askedAboutImage[imageId] = true;
  galleryIdOfImage(imageId).then(
    (answerGalleryId) => {
      reader.galleriesOfImage[imageId] = answerGalleryId;
      whenAnswered();
    },
    (e: unknown) => {
      // A question that could not be asked is one worth asking again — the reader
      // gets Stash's own lightbox in the meantime.
      delete reader.askedAboutImage[imageId];
      console.error(
        "[mangaReader] could not ask which gallery this image is in:",
        e
      );
    }
  );
}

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
export function handOverChapters(
  lightbox: Element,
  gallery: MangaReaderGallery
): void {
  if (!bridged()) return;
  if (
    reader.handedFor?.lightbox === lightbox &&
    reader.handedFor.gallery === gallery.id
  )
    return;

  reader.handedFor = { lightbox, gallery: gallery.id };
  takeOver({
    images: gallery.images,
    totalCount: gallery.images.length,
  });
}
