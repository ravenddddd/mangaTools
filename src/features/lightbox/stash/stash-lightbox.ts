/**
 * What this plugin knows about Stash's lightbox: its markup, how to read where it
 * is, how to move it, and how to fetch the pages it is showing.
 *
 * Every name in here is an assumption about a component Stash does not expose —
 * `LightboxComponent` is a plain `React.FC` with no `PatchComponent` wrapper, so
 * there is no supported way in and this is the boundary where that is admitted.
 * Keeping the assumptions in one file is what makes them checkable against
 * Stash's source, and what the test suite can pin the parts of that are pure
 * (`parseIndicator`, `galleryIdFromPath`).
 *
 * If Stash renames something here, the reader stops working — so everything that
 * reads the lightbox returns null rather than guessing, and the caller turns the
 * mode off. A reader that cannot tell where it is must not draw anything.
 */
import { fetchGalleryFiles, type GalleryFileScope } from "@/core/gallery-files";
import { gqlDoc, requirePluginApi } from "@/core/plugin-api";
import type { MangaReaderOrder } from "@/features/lightbox/types";
import type { MangaReaderPage } from "@/features/lightbox/layout/spreads";
import { markedInStore } from "@/core/store-bridge";

/**
 * The selectors, spelled once so a page of Stash's markup is read the same way
 * everywhere.
 *
 * The header's indicator and the carousel are both still read — for where the
 * lightbox is, and for which image is at that place. What used to be here beside
 * them, classes as well as selectors, outlived the code that read it; a name nothing
 * reads is a name that goes stale without anybody noticing.
 */
export const SELECTOR_LIGHTBOX = ".Lightbox";
export const SELECTOR_DISPLAY = ".Lightbox-display";
export const SELECTOR_INDICATOR = ".Lightbox-header-indicator";
export const SELECTOR_CAROUSEL = ".Lightbox-carousel";

/**
 * Stash's own next/previous buttons, the chevrons either side of the image.
 *
 * A class rather than a selector because the plugin walks up to one from a click's
 * target; the two buttons are the same component twice, so the icon inside is what
 * tells them apart — see navDirection in reader-input.ts.
 */
export const CLASS_NAVBUTTON = "Lightbox-navbutton";
/**
 * Stash's own loading spinner, which it renders *instead of* the header and carousel
 * while a page is being fetched or swapped.
 *
 * The difference matters: for those moments there is no header to read and no carousel
 * to ask, and that is not the lightbox having changed under this plugin — it is the
 * lightbox being busy. See lightboxIsLoading.
 */
export const CLASS_LOADING = "LoadingIndicator";

/** Where the lightbox is, as far as the reader can tell. */
export interface LightboxPosition {
  /** 1-based, as the lightbox's own header counts */
  current: number;
  total: number;
}

/**
 * Reads the lightbox's header, which spells out "N / M".
 *
 * That text is the lightbox's own statement of where it is, which is why it is
 * what this plugin reads rather than the carousel's image: the header is one
 * element with one meaning, where the carousel holds several slides at once and
 * which of them is current depends on its internals.
 *
 * Null whenever the text is not the shape expected. A gallery of one image has no
 * counter at all — Stash draws it only when there is more than one — and that is a
 * null too, for the same reason as any other: nothing may be assumed from it.
 */
export function parseIndicator(text: string): LightboxPosition | null {
  const match = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(text);
  if (!match) return null;

  const current = Number(match[1]);
  const total = Number(match[2]);
  if (!total || current < 1 || current > total) return null;

  return { current, total };
}

/** Where the lightbox is, or null when it cannot be told. */
export function readPosition(root: Element): LightboxPosition | null {
  const indicator = root.querySelector(SELECTOR_INDICATOR);
  // The counter is the <b> inside the header: the span beside it is the chapter
  // name, which is not a number.
  const counter = indicator?.querySelector("b");
  if (!counter) return null;

  return parseIndicator(counter.textContent || "");
}

/** The gallery a path belongs to, or null for any other page. */
export function galleryIdFromPath(pathname: string): string | null {
  const match = /^\/galleries\/(\d+)/.exec(pathname);
  return match ? match[1] : null;
}

/**
 * Which gallery an image is in, as the server answers it.
 *
 * Asked when the path cannot say which gallery a lightbox belongs to: on a gallery's
 * own page the URL is the whole answer (see galleryIdFromPath), but a scene's, a
 * performer's or a tag's page opens the lightbox over *that entity's* galleries, and
 * nothing in the address bar names one.
 *
 * **The answer comes from the server rather than from the page**, and that is a
 * correction rather than a preference: the page was tried first. A scene's Galleries
 * tab draws each gallery as a card with its images under it, so the image the
 * lightbox is on is one of the ones in that card — except when it is not. On a real
 * page of the user's, the image the lightbox was showing was in no `.gallery-card` at
 * all (the page's own copies had been swapped for lazy-loading placeholders), and the
 * plugin declined to take the lightbox over with nothing said. The layout is Stash's
 * to change; the image's galleries are a fact.
 *
 * Marked galleries only: an image can be in several, and the one this plugin manages
 * is the only one whose lightbox it has any business in — which is also the condition
 * the takeover itself is under.
 *
 * Null for an image in no gallery of ours, and for a Stash that cannot answer.
 */
export const IMAGE_GALLERIES_QUERY_TEXT = [
  "query MangaReaderImageGalleries($id: ID) {",
  "  findImage(id: $id) {",
  "    id",
  "    galleries {",
  "      id",
  "    }",
  "  }",
  "}",
].join("\n");

let imageGalleriesQuery: unknown = null;

export async function galleryIdOfImage(
  imageId: string
): Promise<string | null> {
  if (!imageGalleriesQuery) {
    imageGalleriesQuery = gqlDoc(
      IMAGE_GALLERIES_QUERY_TEXT,
      "build the image's galleries query"
    );
  }
  const query = imageGalleriesQuery;
  if (!query) return null;

  const data = (await requirePluginApi()
    .utils.StashService.getClient()
    // no-cache, as with the gallery query: this is read once per lightbox and
    // nothing else in the page wants it in Apollo's cache.
    .query({
      query,
      variables: { id: imageId },
      fetchPolicy: "no-cache",
    })
    .then((res) => res?.data)) as
    | { findImage?: { galleries?: Array<{ id?: string }> } }
    | undefined;

  const galleries = data?.findImage?.galleries || [];
  for (let i = 0; i < galleries.length; i++) {
    const id = galleries[i]?.id ? String(galleries[i].id) : "";
    if (id && markedInStore(id) === true) return id;
  }

  return null;
}

/**
 * Presses one of the lightbox's own arrow keys, once.
 *
 * **One press, never a burst.** Stash's own key handler drops a press that arrives
 * while a page is still swapping (`isSwitchingPageRef` in its lightbox — "rapid
 * inputs are dropped", as its comment puts it), so two presses in the same tick
 * advance one page rather than two. This dispatches one press and nothing more.
 *
 * The event is dispatched on `document`, where the lightbox listens, and is
 * deliberately not `isTrusted` — which is how the reader's own key handler tells
 * it from a real key press and lets it through.
 */
export function pressArrow(direction: 1 | -1): void {
  document.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: direction > 0 ? "ArrowRight" : "ArrowLeft",
      bubbles: true,
      cancelable: true,
    })
  );
}

/**
 * Whether this lightbox is the thing filling the screen.
 *
 * Asked the way Stash asks it when its own lightbox goes away — the fullscreen
 * element is the container, or something inside it — because fullscreen can be the
 * browser's own too (F11 sets no element at all), and that is not this lightbox's
 * business to leave.
 */
export function inFullscreen(lightbox: Element): boolean {
  const element = document.fullscreenElement as Element | null | undefined;
  return element ? lightbox.contains(element) : false;
}

/**
 * Closes the lightbox, through Stash's own Escape.
 *
 * Stash listens for it on the document and closes — the same `close()` its own
 * click-on-the-background runs, so this is Stash's path rather than a second idea
 * of what closing means. The plugin needs it because its container covers the slide
 * that click would have landed on: everything under the pages is ours, so a click
 * there has to be turned back into what Stash would have done with it.
 */
export function pressEscape(): void {
  document.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    })
  );
}

/**
 * Reads the order the lightbox is showing its images in, from the URL.
 *
 * **The pages have to be fetched in the order they are being shown.** The lightbox
 * opened from the gallery page's Chapters tab is Stash's own and always path — but
 * the one opened from the Images tab holds *the list's* images, in the list's own
 * sort, and that is a list the reader never sees. Pairing path-ordered pages
 * against a title-ordered carousel draws the wrong pages, and puts every index
 * this plugin computes — which page a screen starts at, which thumbnail to click
 * to reach a chapter — off by however much the two orders disagree.
 *
 * The URL is where the list keeps its filter (`?sortby=title&perPage=500`), and
 * Stash clears it when you leave the tab that owns it — so an absent `sortby` is
 * the case with no list behind it, which is the Chapters-tab lightbox and its path
 * order. Both read correctly, which is the only property that matters here.
 *
 * The direction rule is Stash's own, from `configureFromDecodedParams` in
 * `models/list-filter/filter.ts`: absent means ascending, *except* for `date`,
 * which means descending. Reproduced rather than simplified — a `date` list sorted
 * the other way would be a mismatch like any other.
 *
 * Filtered lists — a search term, a criterion in `c=` — are a mismatch this cannot
 * see, and they fail the check the caller already makes: the lightbox's own count
 * of how many images it is showing no longer matches the pages fetched here, so
 * nothing is drawn.
 *
 * **A guess, asked for only where the address bar can be right.** A gallery card's
 * preview is the gallery, which Stash itself fetches in path order whatever the list
 * is sorted by, so the caller does not come here for one at all (see gallerySource
 * in reader-state.ts). Everywhere else the address bar is the sort of the list the
 * lightbox holds — and can still be describing another list entirely, which is why
 * the answer is verified against the lightbox's own slides and replaced with path
 * when they disagree (see orderAgrees). Nothing here should be trusted with the
 * question "what order is this lightbox in".
 */
export function lightboxOrder(search: string): MangaReaderOrder {
  const params = new URLSearchParams(search || "");
  const sort = params.get("sortby") || "path";
  const direction = params.get("sortdir");

  return {
    sort,
    direction:
      direction === "desc" || (direction === null && sort === "date")
        ? "DESC"
        : "ASC",
  };
}

/** The path-ascending order physical page positions are defined in. */
export function pathOrder(): MangaReaderOrder {
  return { sort: "path", direction: "ASC" };
}

/** Whether an order is the one physical page positions are defined in. */
export function isPathAscending(order: MangaReaderOrder): boolean {
  const path = pathOrder();
  return order.sort === path.sort && order.direction === path.direction;
}

/** Whether the address bar's filter narrows or searches the list behind it. */
export function lightboxIsFiltered(search: string): boolean {
  const params = new URLSearchParams(search || "");
  const query = (params.get("q") || "").trim();
  return query.length > 0 || params.getAll("c").some((value) => value !== "");
}

/**
 * One query for everything opening a gallery needs.
 *
 * One query, one round trip: the gallery and its pages.
 *
 * The image filter is copied from GalleryViewer, which is the list the lightbox is
 * opened with: `per_page: -1` and the order the lightbox is being shown in. **The
 * sort has to match**, because the pairing is only meaningful against that order —
 * see lightboxOrder for where it comes from.
 *
 * The sort and the direction are *variables* rather than text spliced into the
 * query, because they come from the URL: a `sortby` with a quote in it would
 * otherwise be able to write GraphQL. Both are always sent — the server's default
 * when `sort` is unset is `title`, not `path`, so leaving one out would silently
 * ask for an order the lightbox is not showing.
 */
export const GALLERY_QUERY_TEXT = [
  "query MangaReaderGallery($galleryId: ID!, $sort: String, $direction: SortDirectionEnum, $withPathIds: Boolean!) {",
  "  findGallery(id: $galleryId) {",
  "    id",
  "    custom_fields",
  "    chapters {",
  "      title",
  "      image_index",
  "    }",
  "  }",
  "  pages: findImages(",
  "    image_filter: { galleries: { value: [$galleryId], modifier: INCLUDES } }",
  "    filter: { per_page: -1, sort: $sort, direction: $direction }",
  "  ) {",
  "    images {",
  "      id",
  "      title",
  "      visual_files {",
  "        __typename",
  "        ... on VideoFile {",
  "          path",
  "          video_codec",
  "        }",
  "        ... on ImageFile {",
  "          path",
  "          width",
  "          height",
  "        }",
  "      }",
  "      paths {",
  "        image",
  "      }",
  "      galleries {",
  "        id",
  "        title",
  "        folder {",
  "          path",
  "        }",
  "      }",
  "    }",
  "  }",
  "  byPath: findImages(",
  "    image_filter: { galleries: { value: [$galleryId], modifier: INCLUDES } }",
  '    filter: { per_page: -1, sort: "path", direction: ASC }',
  "  ) @include(if: $withPathIds) {",
  "    images {",
  "      id",
  "    }",
  "  }",
  "}",
].join("\n");

let galleryQuery: unknown = null;

/**
 * Where the lightbox is and which image is there, read from its carousel.
 *
 * The carousel is not a library: Stash renders one child per image and slides them
 * by setting the container's `left` to `-N * 100vw`, so both the index and the
 * image at it are readable — the child at that offset is the one that was given an
 * `<img>` (only the current image and its neighbours are rendered).
 *
 * It is also where the reader starts from: the place is found by *which image* is
 * showing rather than by counting to it, so nothing has to agree about the order
 * first. Whether the list is in the lightbox's order at all is the next question,
 * and it is answered by the slides either side of this one — see carouselSlides.
 *
 * Null when any of it cannot be read — no carousel, a `left` that is not the shape
 * expected, nothing rendered where the offset points. A reader that cannot tell
 * which image it is looking at does not get to conclude anything from it.
 */
export function carouselImage(
  lightbox: Element
): { at: number; id: string; fileId: string | null } | null {
  const carousel = carouselOf(lightbox);
  if (!carousel) return null;

  const slide = carousel.element.children[carousel.at];
  const media = slide?.querySelector("img") || slide?.querySelector("video");
  const src = (media as HTMLImageElement | HTMLVideoElement | null)?.src || "";
  const id = /\/image\/([^/]+)\//.exec(src)?.[1];
  if (!id) return null;

  // The fragment is this plugin's own: when the occurrence list is handed to
  // Stash, each slide's URL carries `#<file id>` so its React key is unique — and
  // so the reader can tell which occurrence is on screen, which an image id
  // cannot when the same content appears more than once. See fetchPhysicalGallery.
  const fileId = /#([^#\s]+)$/.exec(src)?.[1] || null;

  return { at: carousel.at, id, fileId };
}

/** The carousel, and the index its own `left` says is on screen */
function carouselOf(
  lightbox: Element
): { element: HTMLElement; at: number } | null {
  const element = lightbox.querySelector(
    SELECTOR_CAROUSEL
  ) as HTMLElement | null;
  if (!element) return null;

  const offset = /^(-?\d+(?:\.\d+)?)vw$/.exec(element.style?.left || "");
  if (!offset) return null;

  const at = Math.round(-Number(offset[1]) / 100);
  if (!Number.isFinite(at) || at < 0) return null;

  return { element, at };
}

/**
 * The slides the carousel has actually drawn, by index.
 *
 * Stash renders the current slide and one either side of it, and nothing else
 * (`i >= currentIndex - 1 && i <= currentIndex + 1` in Lightbox.tsx), which is
 * enough to answer a question the address bar cannot: **is the list in hand in the
 * order this lightbox is showing?** A list that disagrees at a neighbour disagrees
 * everywhere after the first page, and a reader drawn from it turns to pages the
 * gallery does not have there.
 *
 * The index is the carousel's own — the same one `carouselImage` reports — so a
 * caller compares them against the same list position for position.
 *
 * Null when the carousel cannot be read, or has drawn nothing: a reader that cannot
 * tell does not get to conclude anything, which is the rule this whole file follows.
 */
export function carouselSlides(
  lightbox: Element
): Array<{ at: number; id: string }> | null {
  const carousel = carouselOf(lightbox);
  if (!carousel) return null;

  const slides: Array<{ at: number; id: string }> = [];

  for (let at = carousel.at - 1; at <= carousel.at + 1; at++) {
    const slide = carousel.element.children[at];
    const media = slide?.querySelector("img") || slide?.querySelector("video");
    const src =
      (media as HTMLImageElement | HTMLVideoElement | null)?.src || "";
    const id = /\/image\/([^/]+)\//.exec(src)?.[1];
    if (id) slides.push({ at, id });
  }

  return slides.length > 0 ? slides : null;
}

interface GalleryPayload {
  findGallery?: {
    id?: string;
    custom_fields?: unknown;
    chapters?: Array<{ title?: string; image_index?: number }>;
  };
  pages?: {
    images?: Array<{
      id: string;
      title?: string;
      visual_files?: Array<{
        __typename?: string;
        path?: string;
        video_codec?: string;
        width?: number;
        height?: number;
      }>;
      paths?: { image?: string };
      galleries?: Array<{
        id: string;
        title?: string;
        folder?: { path?: string } | null;
      }>;
    }>;
  };
  /** Only asked for when the order is not path — see fetchGallery */
  byPath?: { images?: Array<{ id: string }> };
}

/**
 * An image as Stash's lightbox reads one — see the bridge and the takeover.
 *
 * The fields are Stash's own, and the ones that matter beyond drawing are the two
 * its display reads: `title`, and the `path` it falls back to when there is no
 * title — `imageTitle` in `src/core/files.ts` is title-else-filename, and it says
 * "No File Name" only when there is no path at all. Handing over an image without
 * one is a lightbox that cannot name what it is showing.
 */
export interface LightboxImage {
  id: string;
  title: string;
  paths: { image: string; thumbnail?: string; preview?: string };
  /**
   * The galleries this image is in, as Stash's own lightbox reads them.
   *
   * Carried for one reason: that lightbox renders its footer's link back to the
   * gallery from the image it is showing, and an image that belongs to no gallery has
   * no link to render. The list this plugin hands over is the gallery's own, so the
   * answer is always the one gallery it is being read from — and `folder` is what
   * Stash names a gallery by when it has no title.
   */
  galleries: Array<{
    id: string;
    title: string;
    folder: { path: string } | null;
  }>;
  visual_files: Array<{
    __typename: string;
    path: string;
    video_codec?: string;
    width: number;
    height: number;
  }>;
}

export interface GalleryAnswer {
  pages: MangaReaderPage[];
  /**
   * The same images, in the same order, in the shape Stash's own lightbox reads.
   *
   * Built here rather than in the takeover because this is the file that knows
   * what Stash's markup expects: `paths.image` is the picture, and `visual_files`
   * is what tells a video from a still and gives the native size.
   */
  images: LightboxImage[];
  /** This gallery's custom fields, as Stash holds them */
  customFields: unknown;
  /** Whether the pages are file occurrences rather than deduplicated images. */
  physical: boolean;
  /** Whether the pages are the gallery's full canonical path-ordered list. */
  canonical: boolean;
  /** Stash's own chapters, in the shape its own field has */
  stashChapters: { title?: string; image_index?: number }[];
  /**
   * The gallery's physical scope and size, when this answer is a file list.
   *
   * The scope is what revalidation asks about — a file count says "something
   * changed", where `image_count` cannot see a duplicate occurrence being added or
   * removed — and `fileTotal` is the answer it was read with.
   */
  fileScope?: GalleryFileScope;
  fileTotal?: number;
  /**
   * The gallery's image ids in path order, or null when they were not asked for.
   *
   * Asked for only when the pages themselves are not in path order, because that
   * is the only case that needs them: Stash's chapter numbers count in path order,
   * so translating one into an image means counting that way. When the pages *are*
   * path-ordered they are that list already, and asking twice would be the same
   * answer at twice the price.
   */
  pathIds: string[] | null;
}

/**
 * How many images a gallery has, and nothing else.
 *
 * Asked when a gallery's pages are already in hand — see revalidate in reader-gallery.ts.
 * The one thing that can make that list stale is the gallery's membership changing,
 * and the count moves exactly when it does: an image deleted, or one added. It is
 * cheaper than the pages by orders of magnitude, and unlike the lightbox's own
 * counter it needs no markup — that counter is absent while the lightbox loads and
 * for a gallery of one image.
 */
export const GALLERY_IMAGE_COUNT_QUERY_TEXT = [
  "query MangaReaderGalleryImageCount($galleryId: ID!) {",
  "  findGallery(id: $galleryId) {",
  "    id",
  "    image_count",
  "  }",
  "}",
].join("\n");

let galleryImageCountQuery: unknown = null;

/**
 * The number of images Stash says a gallery has, or null when it did not say.
 *
 * Null is the same answer as a server that could not be asked: the caller's cached
 * pages stand, because they are what the reader would have had anyway and a
 * background check has no business turning a reader off.
 */
export async function fetchImageCount(
  galleryId: string
): Promise<number | null> {
  if (!galleryImageCountQuery) {
    galleryImageCountQuery = gqlDoc(
      GALLERY_IMAGE_COUNT_QUERY_TEXT,
      "build the gallery's image count query"
    );
  }
  const query = galleryImageCountQuery;
  if (!query) return null;

  const data = (await requirePluginApi()
    .utils.StashService.getClient()
    // no-cache, like every query in this half: asked once per opening, and nothing
    // else in the page wants it in Apollo's normalised cache.
    .query({
      query,
      variables: { galleryId },
      fetchPolicy: "no-cache",
    })
    .then((res) => res?.data)) as
    | { findGallery?: { image_count?: number | null } }
    | undefined;

  const count = data?.findGallery?.image_count;
  return typeof count === "number" ? count : null;
}

/**
 * Everything opening a gallery needs when the pages are **file occurrences**.
 *
 * Stash's own gallery fields come with it — the plugin's chapter field, Stash's
 * chapters and the gallery's own name for the lightbox's footer — and `byPath`
 * is the deduped path order its chapter numbers count in.
 */
export const PHYSICAL_GALLERY_QUERY_TEXT = [
  "query MangaReaderPhysicalGallery($galleryId: ID!, $byPath: Boolean!) {",
  "  findGallery(id: $galleryId) {",
  "    id",
  "    title",
  "    folder {",
  "      id",
  "      path",
  "    }",
  "    files {",
  "      id",
  "    }",
  "    custom_fields",
  "    chapters {",
  "      title",
  "      image_index",
  "    }",
  "  }",
  "  byPath: findImages(",
  "    image_filter: { galleries: { value: [$galleryId], modifier: INCLUDES } }",
  '    filter: { per_page: -1, sort: "path", direction: ASC }',
  "  ) @include(if: $byPath) {",
  "    images {",
  "      id",
  "    }",
  "  }",
  "}",
].join("\n");

let physicalGalleryQuery: unknown = null;

interface PhysicalGalleryPayload {
  findGallery?: {
    id?: string | number;
    title?: string | null;
    folder?: { id?: string | number; path?: string } | null;
    files?: { id?: string | number }[];
    custom_fields?: unknown;
    chapters?: Array<{ title?: string; image_index?: number }>;
  } | null;
  byPath?: { images?: Array<{ id?: string | number }> };
}

/**
 * The gallery's pages as its files, in path order.
 *
 * See gallery-files.ts for what a gallery's physical scope is and why the order is
 * the server's. Two requests: the gallery's own fields and scope, then the files.
 */
async function fetchPhysicalGallery(
  galleryId: string
): Promise<GalleryAnswer | null> {
  if (!physicalGalleryQuery) {
    physicalGalleryQuery = gqlDoc(
      PHYSICAL_GALLERY_QUERY_TEXT,
      "build the physical gallery query"
    );
  }
  const query = physicalGalleryQuery;
  if (!query) throw new Error("[mangaReader] no physical gallery query");

  const data = (await requirePluginApi()
    .utils.StashService.getClient()
    .query({
      query,
      variables: { galleryId, byPath: true },
      fetchPolicy: "no-cache",
    })
    .then((res) => res?.data)) as PhysicalGalleryPayload | undefined;

  const gallery = data?.findGallery;
  const scope: GalleryFileScope = {
    folderId: gallery?.folder?.id ? String(gallery.folder.id) : null,
    zipFileId: gallery?.files?.[0]?.id ? String(gallery.files[0].id) : null,
  };
  const list = await fetchGalleryFiles(galleryId, scope);

  // A gallery with no physical file scope (or no file list to read) keeps its
  // deduplicated images as canonical pages.
  if (list.files.length === 0) return null;

  const pages: MangaReaderPage[] = list.files.map((file) => ({
    // The file id is the page identity; the image id is what the bytes and the
    // carousel are keyed by. See MangaReaderPage.
    id: file.fileId,
    imageId: file.imageId,
    width: file.width,
    height: file.height,
    url: file.imageUrl,
  }));

  // Every occurrence links back to this one gallery, and the gallery's own name is
  // what Stash's footer renders when the image has no title.
  const back = {
    id: String(gallery?.id ?? galleryId),
    title: String(gallery?.title || ""),
    folder: gallery?.folder?.path
      ? { path: String(gallery.folder.path) }
      : null,
  };

  const images: LightboxImage[] = list.files.map((file) => ({
    id: file.imageId,
    title: file.title,
    // A fragment makes each occurrence a distinct React key in Stash's lightbox
    // (it keys its slides on this string); it is never sent to the server, so the
    // request — and its immutable cache entry — is still the image's own.
    paths: {
      image: file.imageUrl ? file.imageUrl + "#" + file.fileId : file.imageUrl,
      // Stash's nav strip picks preview-else-thumbnail; a missing key reads as
      // "not the preview" and leaves the strip asking for an undefined source.
      thumbnail: file.thumbnail,
      preview: file.preview,
    },
    galleries: [back],
    visual_files: [
      {
        __typename: "ImageFile",
        path: file.path,
        width: file.width,
        height: file.height,
      },
    ],
  }));

  return {
    pages,
    images,
    customFields: gallery?.custom_fields,
    physical: true,
    canonical: true,
    stashChapters: gallery?.chapters || [],
    pathIds: (data?.byPath?.images || []).map((image) => String(image.id)),
    fileScope: scope,
    fileTotal: list.total,
  };
}

/**
 * The pages of a gallery, in the order the lightbox shows them.
 *
 * A page's size comes from its first visual file that reported one; a page with
 * none still counts, because dropping it would shift every pair after it. That is
 * the one place a missing size matters, and it is why spreads.ts treats an unknown
 * size as an ordinary page rather than as a spread.
 */
export async function fetchGallery(
  galleryId: string,
  order: MangaReaderOrder,
  canonical: boolean
): Promise<GalleryAnswer> {
  // Physical pages are a question about *which occurrence* an image is, and an
  // occurrence only has a position in path order — the order Stash's own chapter
  // numbers count in. Any other sort, or a list known to be narrowed by a filter,
  // keeps the deduped projection.
  if (canonical && isPathAscending(order)) {
    const physical = await fetchPhysicalGallery(galleryId);
    if (physical) return physical;
  }

  return fetchImageGallery(galleryId, order, canonical);
}

async function fetchImageGallery(
  galleryId: string,
  order: MangaReaderOrder,
  canonical: boolean
): Promise<GalleryAnswer> {
  if (!galleryQuery) {
    galleryQuery = gqlDoc(GALLERY_QUERY_TEXT, "build the gallery query");
  }
  const query = galleryQuery;
  if (!query) throw new Error("[mangaReader] no gallery query document");

  // The path-ordered ids are needed to translate Stash's chapter numbers, and are
  // only worth asking for when the pages are not already in that order.
  const pathIdsNeeded = order.sort !== "path";

  const data = await requirePluginApi()
    .utils.StashService.getClient()
    // no-cache: this is read once per gallery opened and nothing else in the page
    // wants it in Apollo's normalised cache — the lightbox's own query is the one
    // that belongs there, and two writers of the same Image objects is how a
    // cache starts disagreeing with itself.
    .query({
      query,
      variables: {
        galleryId,
        sort: order.sort,
        direction: order.direction,
        withPathIds: pathIdsNeeded,
      },
      fetchPolicy: "no-cache",
    })
    .then((res) => res?.data as GalleryPayload | undefined);

  const pages: MangaReaderPage[] = (data?.pages?.images || []).map((image) => {
    const file = (image.visual_files || []).find(
      (f) => typeof f?.width === "number" && typeof f?.height === "number"
    );

    return {
      id: String(image.id),
      width: file?.width || 0,
      height: file?.height || 0,
      // Stash's own URL for the image, kept for the query on it — which is a
      // version stamp, and is the whole reason this field is fetched at all. See
      // pageUrl in spreads.ts.
      url: image.paths?.image || "",
    };
  });

  const images: LightboxImage[] = (data?.pages?.images || []).map((image) => {
    const files = image.visual_files || [];
    const sized = files.find(
      (f) => typeof f?.width === "number" && typeof f?.height === "number"
    );
    // A file with no size still names the image, so the name comes from whichever
    // file the API listed first, not from the one that was measured.
    const file = files[0];

    return {
      id: String(image.id),
      // Passed through as it came: Stash's lightbox shows a title when there is one
      // and the file's name when there is not, and telling it which is which is the
      // whole of this plugin's part in that.
      title: String(image.title ?? ""),
      paths: { image: image.paths?.image || "" },
      visual_files: [
        {
          __typename: String(
            sized?.__typename || file?.__typename || "ImageFile"
          ),
          path: String(sized?.path ?? file?.path ?? ""),
          video_codec: sized?.video_codec ?? file?.video_codec,
          width: sized?.width || 0,
          height: sized?.height || 0,
        },
      ],
      // As they came, and always a list: Stash asks whether there are any, so an image
      // with none and an image nobody asked about have to look the same to it.
      galleries: (image.galleries || []).map((gallery) => ({
        id: String(gallery.id),
        title: String(gallery.title ?? ""),
        folder: gallery.folder
          ? { path: String(gallery.folder.path ?? "") }
          : null,
      })),
    };
  });

  return {
    pages,
    images,
    customFields: data?.findGallery?.custom_fields || {},
    physical: false,
    canonical,
    stashChapters: data?.findGallery?.chapters || [],
    pathIds: pathIdsNeeded
      ? (data?.byPath?.images || []).map((image) => String(image.id))
      : null,
  };
}

/**
 * Whether the lightbox is busy: fetching the page it is on, or swapping to another.
 *
 * It renders a spinner in place of everything else while it is, so "no header and no
 * carousel" is this rather than a change in its markup. The reader waits it out
 * instead of concluding anything — the screen it drew a moment ago is still the right
 * one, and the lightbox will be back.
 */
export function lightboxIsLoading(lightbox: Element): boolean {
  return lightbox.querySelector("." + CLASS_LOADING) !== null;
}
