/**
 * What this plugin knows about Stash's lightbox: its markup, how to read where it
 * is, and how to fetch the pages it is showing.
 *
 * Every name in here is an assumption about a component Stash does not expose —
 * `LightboxComponent` is a plain `React.FC` with no `PatchComponent` wrapper, so
 * there is no supported way in and this is the boundary where that is admitted.
 * Keeping the assumptions in one file is what makes them checkable against
 * Stash's source, and what the test suite can pin the parts of that are pure
 * (`galleryIdFromPath`).
 *
 * If Stash renames something here, the reader stops working — so everything that
 * reads the lightbox returns null rather than guessing, and the caller turns the
 * mode off. A reader that cannot tell where it is must not draw anything.
 *
 * @packageDocumentation
 */
import {
  fetchGalleryFilesForGallery,
  filesInScope,
  galleryScopeOf,
  type GalleryFileEntry,
  type GalleryFileScope,
} from "@/core/gallery-files";
import { chapterManagementActiveFor } from "@/core/fields";
import { lazyGqlDoc } from "@/core/client";
import { isScenePath } from "@/core/location";
import { gqlDoc, requirePluginApi } from "@/core/plugin-api";
import type {
  MangaReaderOrder,
  MangaReaderPaging,
  MangaReaderPageChunk,
} from "@/features/lightbox/types";
import type { MangaReaderPage } from "@/features/lightbox/layout/spreads";

/**
 * The selectors, spelled once so a page of Stash's markup is read the same way
 * everywhere.
 */
export const SELECTOR_LIGHTBOX = ".Lightbox";
/** Selector for Stash's lightbox display container. */
export const SELECTOR_DISPLAY = ".Lightbox-display";
/** Selector for Stash's lightbox carousel. */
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

const STASH_SHORTCUT_KEYS = "dDrR`0123456789";

/**
 * Keys Stash's lightbox binds to its carousel: `d d` delete (Lightbox.tsx) and
 * `r`, digits, backtick rating (hooks/keybinds.ts useRatingKeybinds).
 *
 * @param key - The keyboard event's key value
 * @returns True when Stash's lightbox binds this key
 */
export function isStashShortcutKey(key: string): boolean {
  return key.length === 1 && STASH_SHORTCUT_KEYS.includes(key);
}

/**
 * The gallery a path belongs to, or null for any other page.
 *
 * @param pathname - The page pathname to read
 * @returns The gallery id, or null when the path is not a gallery page
 */
export function galleryIdFromPath(pathname: string): string | null {
  const match = /^\/galleries\/(\d+)/.exec(pathname);
  return match ? match[1] : null;
}

/** Selector for Stash's scene galleries tab container. */
const SELECTOR_SCENE_GALLERIES = ".scene-galleries";

/**
 * Whether a clicked element, or the page itself, is a scene's single-gallery
 * viewer.
 *
 * @param target - The clicked element, or null to check the page
 * @returns True when the scene page's gallery pane holds the viewer
 */
export function sceneGalleryViewer(target?: Element | null): boolean {
  if (!isScenePath(window.location.pathname)) return false;
  if (target) {
    return !!target
      .closest(".tab-pane")
      ?.querySelector(SELECTOR_SCENE_GALLERIES);
  }
  return (
    document.querySelector(".tab-pane " + SELECTOR_SCENE_GALLERIES) !== null
  );
}

/**
 * The galleries an image belongs to, as the server answers them.
 *
 * Asked only for a scene page's single-gallery viewer, whose bare image grid
 * carries no gallery id or card: the path names the scene and not the gallery, so
 * the server's answer is used. Gallery pages and cards answer without it, and an
 * ordinary image list such as `/images` is not looked up at all.
 *
 * Returns every gallery id; the reader picks against the current store and scope
 * when it reads this, so a store that answers later needs no new query. Null when
 * Stash cannot answer.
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

/**
 * Asks Stash which galleries contain an image.
 *
 * @param imageId - The image id to look up
 * @returns The gallery ids, or null when the query cannot run
 */
export async function imageGalleryIds(
  imageId: string
): Promise<string[] | null> {
  if (!imageGalleriesQuery) {
    imageGalleriesQuery = gqlDoc(IMAGE_GALLERIES_QUERY_TEXT);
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
  const ids: string[] = [];
  for (let i = 0; i < galleries.length; i++) {
    const id = galleries[i]?.id ? String(galleries[i].id) : "";
    if (id) ids.push(id);
  }

  return ids;
}

/**
 * Whether this lightbox is the thing filling the screen.
 *
 * Asked the way Stash asks it when its own lightbox goes away — the fullscreen
 * element is the container, or something inside it — because fullscreen can be the
 * browser's own too (F11 sets no element at all), and that is not this lightbox's
 * business to leave.
 *
 * @param lightbox - The lightbox element to check
 * @returns True when this lightbox fills the screen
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
 * Reads the order the lightbox is showing its images in from the URL.
 *
 * The URL's `sortby` names the list the lightbox was opened from; without it the
 * order is path. Direction follows Stash's rule: an absent `sortdir` means
 * ascending except for `date`, which means descending. Filtered lists narrow
 * Stash's list but not our gallery query, so the answer is marked non-canonical
 * (see placeForGallery).
 *
 * A guess only: a card preview is path and never comes here (see gallerySource
 * in reader-state.ts), and every other answer is verified against the lightbox's
 * own slides and replaced with path when they disagree (see orderAgrees).
 *
 * @param search - The URL query string, with or without its leading "?"
 * @returns The order the URL names, defaulting to path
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

/**
 * The path-ascending order physical page positions are defined in.
 *
 * @returns The path-ascending reader order
 */
export function pathOrder(): MangaReaderOrder {
  return { sort: "path", direction: "ASC" };
}

/**
 * Whether an order is the one physical page positions are defined in.
 *
 * @param order - The order to check
 * @returns True when the order is path ascending
 */
export function isPathAscending(order: MangaReaderOrder): boolean {
  const path = pathOrder();
  return order.sort === path.sort && order.direction === path.direction;
}

/**
 * Whether the address bar's filter narrows or searches the list behind it.
 *
 * @param search - The URL query string, with or without its leading "?"
 * @returns True when a search term or criterion is present
 */
export function lightboxIsFiltered(search: string): boolean {
  const params = new URLSearchParams(search || "");
  const query = (params.get("q") || "").trim();
  return query.length > 0 || params.getAll("c").some((value) => value !== "");
}

const GALLERY_META_SELECTION = [
  "  findGallery(id: $galleryId) {",
  "    id",
  "    files {",
  "      path",
  "    }",
  "    custom_fields",
  "    chapters {",
  "      title",
  "      image_index",
  "    }",
  "  }",
].join("\n");

const GALLERY_IMAGES_SELECTION = [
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
].join("\n");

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
  "query MangaReaderGallery($galleryId: ID!, $sort: String, $direction: SortDirectionEnum) {",
  GALLERY_META_SELECTION,
  "  pages: findImages(",
  "    image_filter: { galleries: { value: [$galleryId], modifier: INCLUDES } }",
  "    filter: { per_page: -1, sort: $sort, direction: $direction }",
  "  ) {",
  GALLERY_IMAGES_SELECTION,
  "  }",
  "}",
].join("\n");

/**
 * The query for a filtered gallery list, using Stash's own effective filter
 * variables so membership and order match what the Images tab showed.
 *
 * `$filter` carries the list's page size and sort, and is set to one page of
 * everything by the caller. `$image_filter` carries the gallery scope and the
 * user's criteria exactly as Stash built them.
 */
export const FILTERED_GALLERY_QUERY_TEXT = [
  "query MangaReaderFilteredGallery($galleryId: ID!, $filter: FindFilterType, $image_filter: ImageFilterType) {",
  GALLERY_META_SELECTION,
  "  pages: findImages(filter: $filter, image_filter: $image_filter) {",
  GALLERY_IMAGES_SELECTION,
  "  }",
  "}",
].join("\n");

const galleryQuery = lazyGqlDoc(GALLERY_QUERY_TEXT);
const filteredGalleryQuery = lazyGqlDoc(FILTERED_GALLERY_QUERY_TEXT);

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
 *
 * @param lightbox - The lightbox whose carousel is read
 * @returns The shown slide and its image and file ids, or null
 */
export function carouselImage(lightbox: Element): {
  /** The carousel's own slide index for the image on screen. */
  at: number;
  /** The id of the image on screen. */
  id: string;
  /** The file occurrence id from the image URL's fragment, if it has one. */
  fileId: string | null;
} | null {
  const carousel = carouselOf(lightbox);
  if (!carousel) return null;

  const image = slideImage(carousel.element.children[carousel.at]);
  if (!image) return null;

  // The fragment is this plugin's own: when the occurrence list is handed to
  // Stash, each slide's URL carries `#<file id>` so its React key is unique — and
  // so the reader can tell which occurrence is on screen, which an image id
  // cannot when the same content appears more than once. See fetchPhysicalGallery.
  const fileId = /#([^#\s]+)$/.exec(image.src)?.[1] || null;

  return { at: carousel.at, id: image.id, fileId };
}

/**
 * The image id in a Stash image URL, if it names one.
 *
 * @param src - The image URL
 * @returns The image id, or null when the URL does not name one
 */
export function imageIdFromSrc(src: string): string | null {
  return /\/image\/([^/]+)\//.exec(src)?.[1] || null;
}

/** The image a carousel slide shows, if it has one */
function slideImage(
  slide: Element | undefined
): { src: string; id: string } | null {
  const media = slide?.querySelector("img") || slide?.querySelector("video");
  const src = media?.src || "";
  const id = imageIdFromSrc(src);
  return id ? { src, id } : null;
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
 * The index is the carousel's own — the same one `carouselImage` reports. The
 * carousel's total slide count says whether it holds the whole list or only one
 * page or filtered subset, whose indices are local to that subset.
 *
 * Null when the carousel cannot be read, or has drawn nothing: a reader that cannot
 * tell does not get to conclude anything, which is the rule this whole file follows.
 *
 * @param lightbox - The lightbox whose carousel is read
 * @returns The drawn slides, current index and total slide count, or null
 */
export function carouselSlides(lightbox: Element): {
  /** The slides the carousel has drawn, by its own index. */
  slides: Array<{
    /** The carousel's index for this slide. */
    at: number;
    /** The id of the image the slide shows. */
    id: string;
  }>;
  /** The carousel's own index for the image on screen. */
  current: number;
  /** The carousel's total slide count. */
  total: number;
} | null {
  const carousel = carouselOf(lightbox);
  if (!carousel) return null;

  const slides: Array<{ at: number; id: string }> = [];

  for (let at = carousel.at - 1; at <= carousel.at + 1; at++) {
    const image = slideImage(carousel.element.children[at]);
    if (image) slides.push({ at, id: image.id });
  }

  return slides.length > 0
    ? {
        slides,
        current: carousel.at,
        total: carousel.element.children.length,
      }
    : null;
}

/** The current and total counts Stash's lightbox header shows. */
export interface LightboxCounter {
  /** One-based position of the shown image in the list */
  current: number;
  /** Total number of images in the list */
  total: number;
}

/**
 * Stash's own lightbox page counter, read from its header.
 *
 * Stash shows the global position within the list, so it is the one part of its
 * markup that says which list and which page the lightbox opened with. The
 * plugin's own header is excluded: it is drawn later and uses the reader's
 * already-filtered list.
 *
 * Null when the counter is not drawn, which Stash does for a one-image list.
 *
 * @param lightbox - The lightbox whose header is read
 * @returns The current and total counts, or null
 */
export function lightboxCounter(lightbox: Element): LightboxCounter | null {
  const counter = lightbox.querySelector(
    ".Lightbox-header:not(.manga-reader-chrome) .Lightbox-header-indicator b"
  );
  const match = /(\d+)\s*\/\s*(\d+)/.exec(counter?.textContent || "");
  if (!match) return null;

  const current = Number(match[1]);
  const total = Number(match[2]);
  if (!Number.isFinite(current) || !Number.isFinite(total)) return null;
  return { current, total };
}

interface GalleryImage {
  id: string | number;
  title?: string | null;
  visual_files?: Array<{
    __typename?: string;
    path?: string;
    video_codec?: string;
    width?: number;
    height?: number;
  }> | null;
  paths?: {
    image?: string;
    thumbnail?: string;
    preview?: string;
  } | null;
  galleries?: Array<{
    id: string | number;
    title?: string | null;
    folder?: { path?: string } | null;
  }> | null;
}

interface GalleryPayload {
  findGallery?: {
    id?: string;
    files?: Array<{ path?: string }> | null;
    custom_fields?: unknown;
    chapters?: Array<{ title?: string; image_index?: number }>;
  };
  pages?: {
    images?: GalleryImage[] | null;
  };
}

/**
 * Converts Stash image rows into reader pages.
 *
 * @param images - Image rows from Stash
 * @returns Reader pages in the same order
 */
export function pagesFromGalleryImages(
  images: GalleryImage[]
): MangaReaderPage[] {
  return images.map((image) => {
    const file = (image.visual_files || []).find(
      (f) => typeof f?.width === "number" && typeof f?.height === "number"
    );

    return {
      id: String(image.id),
      width: file?.width || 0,
      height: file?.height || 0,
      // Stash's own URL for the image, kept for the query on it, which is a
      // version stamp and is the whole reason this field is fetched at all. See
      // pageUrl in spreads.ts.
      url: image.paths?.image || "",
    };
  });
}

/**
 * Converts Stash image rows into the image objects Stash's lightbox reads.
 *
 * @param images - Image rows from Stash
 * @param galleryId - The gallery whose files are attached to each image
 * @param files - The gallery's files for footer fallback names
 * @returns Lightbox images in the same order
 */
export function lightboxImagesFromGalleryImages(
  images: GalleryImage[],
  galleryId: string,
  files?: Array<{ path?: string }> | null
): LightboxImage[] {
  return images.map((image) => {
    const visualFiles = image.visual_files || [];
    const sized = visualFiles.find(
      (f) => typeof f?.width === "number" && typeof f?.height === "number"
    );
    // A file with no size still names the image, so the name comes from whichever
    // file the API listed first, not from the one that was measured.
    const file = visualFiles[0];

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
      galleries: (image.galleries || []).map((gallery) =>
        toLightboxGallery({
          ...gallery,
          files: String(gallery.id) === galleryId ? files : undefined,
        })
      ),
    };
  });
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
  /** Stash's id for the image. */
  id: string;
  /** The image's title, or an empty string when it has none. */
  title: string;
  /** The URLs Stash's lightbox draws the image from. */
  paths: {
    /** URL of the full-size image. */
    image: string;
    /** URL of the thumbnail, if one is known. */
    thumbnail?: string;
    /** URL of the preview image, if one is known. */
    preview?: string;
  };
  /**
   * The galleries this image is in, as Stash's own lightbox reads them.
   *
   * Carried for one reason: that lightbox renders its footer's link back to the
   * gallery from the image it is showing, and an image that belongs to no gallery has
   * no link to render. The list this plugin hands over is the gallery's own, so the
   * answer is always the one gallery it is being read from. Stash names a gallery by
   * its title, then its first file, then its folder.
   */
  galleries: Array<{
    /** Stash's id for the gallery. */
    id: string;
    /** The gallery's title. */
    title: string;
    /** The gallery's files, used as a fallback name for the gallery. */
    files: Array<{
      /** Path of the file. */
      path: string;
    }>;
    /** The gallery's folder, used as a final fallback name. */
    folder: {
      /** Path of the folder. */
      path: string;
    } | null;
  }>;
  /** The image's visual files, which tell a video from a still and give its size. */
  visual_files: Array<{
    /** GraphQL type name distinguishing an image file from a video file. */
    __typename: string;
    /** Path of the file on the server. */
    path: string;
    /** Video codec, when the file is a video. */
    video_codec?: string;
    /** Width of the visual file in pixels. */
    width: number;
    /** Height of the visual file in pixels. */
    height: number;
  }>;
}

type LightboxGallery = LightboxImage["galleries"][number];

/** The gallery link Stash's footer reads: title, then first file, then folder. */
function toLightboxGallery(gallery: {
  id?: string | number;
  title?: string | null;
  files?: Array<{ path?: string }> | null;
  folder?: { path?: string } | null;
}): LightboxGallery {
  return {
    id: String(gallery.id ?? ""),
    title: String(gallery.title ?? ""),
    files: (gallery.files || []).map((file) => ({
      path: String(file.path ?? ""),
    })),
    folder: gallery.folder?.path ? { path: String(gallery.folder.path) } : null,
  };
}

/** Reader data loaded for one gallery. */
export interface GalleryAnswer {
  /** The gallery's pages, in the order the lightbox shows them. */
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
  stashChapters: {
    /** The chapter's title, if it has one. */
    title?: string;
    /** Index of the chapter's first image, in path order. */
    image_index?: number;
  }[];
  /**
   * The gallery's physical scope and size, when this answer is a file list.
   *
   * The scope is what revalidation asks about — a file count says "something
   * changed", where `image_count` cannot see a duplicate occurrence being added or
   * removed — and `fileTotal` is the answer it was read with.
   */
  fileScope?: GalleryFileScope;
  /** The gallery's file count the answer was read with. */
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
  /** Lazy page loading state, when this answer is loaded in chunks */
  paging?: MangaReaderPaging;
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
 *
 * @param galleryId - The gallery id to count
 * @returns The image count, or null when Stash did not say
 */
export async function fetchImageCount(
  galleryId: string
): Promise<number | null> {
  if (!galleryImageCountQuery) {
    galleryImageCountQuery = gqlDoc(GALLERY_IMAGE_COUNT_QUERY_TEXT);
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
  "      path",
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
    files?: { id?: string | number; path?: string }[];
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
    physicalGalleryQuery = gqlDoc(PHYSICAL_GALLERY_QUERY_TEXT);
  }
  const query = physicalGalleryQuery;
  if (!query) throw new Error("[mangaReader] no physical gallery query");

  const galleryRequest = requirePluginApi()
    .utils.StashService.getClient()
    .query({
      query,
      variables: { galleryId, byPath: true },
      fetchPolicy: "no-cache",
    })
    .then((res) => res?.data as PhysicalGalleryPayload | undefined);

  const [data, list] = await Promise.all([
    galleryRequest,
    fetchGalleryFilesForGallery(
      galleryId,
      galleryRequest.then((payload) =>
        payload?.findGallery ? galleryScopeOf(payload.findGallery) : null
      )
    ),
  ]);

  const gallery = data?.findGallery;
  const scope: GalleryFileScope = galleryScopeOf(gallery);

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
  const back = toLightboxGallery({
    id: gallery?.id ?? galleryId,
    title: gallery?.title,
    files: gallery?.files,
    folder: gallery?.folder,
  });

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
 *
 * @param galleryId - The gallery id to read
 * @param order - The order the lightbox is showing
 * @param canonical - Whether the list is the gallery's full canonical one
 * @returns The gallery's pages and images
 */
export async function fetchGallery(
  galleryId: string,
  order: MangaReaderOrder,
  canonical: boolean
): Promise<GalleryAnswer> {
  // Physical pages are a question about *which occurrence* an image is, and an
  // occurrence only has a position in path order — the order Stash's own chapter
  // numbers count in. Any other sort, a filtered list, or an inactive chapter
  // management keeps the deduped projection.
  if (
    chapterManagementActiveFor(galleryId) &&
    canonical &&
    isPathAscending(order)
  ) {
    const physical = await fetchPhysicalGallery(galleryId);
    if (physical) return physical;
  }

  return fetchImageGallery(galleryId, order, canonical);
}

function galleryAnswerFrom(
  data: GalleryPayload | undefined,
  galleryId: string,
  canonical: boolean
): GalleryAnswer {
  const list = data?.pages?.images || [];
  return {
    pages: pagesFromGalleryImages(list),
    images: lightboxImagesFromGalleryImages(
      list,
      galleryId,
      data?.findGallery?.files
    ),
    customFields: data?.findGallery?.custom_fields || {},
    physical: false,
    canonical,
    stashChapters: data?.findGallery?.chapters || [],
    pathIds: null,
  };
}

async function fetchImageGallery(
  galleryId: string,
  order: MangaReaderOrder,
  canonical: boolean
): Promise<GalleryAnswer> {
  const query = galleryQuery();
  if (!query) throw new Error("[mangaReader] no gallery query document");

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
      },
      fetchPolicy: "no-cache",
    })
    .then((res) => res?.data as GalleryPayload | undefined);

  return galleryAnswerFrom(data, galleryId, canonical);
}

/**
 * Reads all pages of a filtered gallery list in one query.
 *
 * The variables come from the effective filter Stash used for its own list, with
 * the page size changed to everything. The answer is marked non-canonical, as it
 * is not the gallery's full path list, and stays on deduplicated images.
 *
 * @param galleryId - The gallery id to read
 * @param filter - The find filter carrying the list's sort and full page size
 * @param imageFilter - The image filter carrying the gallery scope and criteria
 * @returns The filtered gallery's pages and images
 */
export async function fetchFilteredGallery(
  galleryId: string,
  filter: Record<string, unknown>,
  imageFilter: Record<string, unknown>
): Promise<GalleryAnswer> {
  const query = filteredGalleryQuery();
  if (!query)
    throw new Error("[mangaReader] no filtered gallery query document");

  const data = await requirePluginApi()
    .utils.StashService.getClient()
    .query({
      query,
      variables: {
        galleryId,
        filter,
        image_filter: imageFilter,
      },
      fetchPolicy: "no-cache",
    })
    .then((res) => res?.data as GalleryPayload | undefined);

  return galleryAnswerFrom(data, galleryId, false);
}

const GALLERY_INDEX_SELECTION = [
  "    images {",
  "      id",
  "      paths {",
  "        image",
  "      }",
  "      visual_files {",
  "        __typename",
  "        ... on ImageFile {",
  "          width",
  "          height",
  "        }",
  "      }",
  "    }",
].join("\n");

const GALLERY_INDEX_QUERY_TEXT = [
  "query MangaReaderGalleryIndex($galleryId: ID!, $filter: FindFilterType, $image_filter: ImageFilterType) {",
  GALLERY_META_SELECTION,
  "  pages: findImages(filter: $filter, image_filter: $image_filter) {",
  GALLERY_INDEX_SELECTION,
  "  }",
  "}",
].join("\n");

const GALLERY_PAGE_QUERY_TEXT = [
  "query MangaReaderGalleryPage($filter: FindFilterType, $image_filter: ImageFilterType) {",
  "  pages: findImages(filter: $filter, image_filter: $image_filter) {",
  GALLERY_IMAGES_SELECTION,
  "  }",
  "}",
].join("\n");

const galleryIndexQuery = lazyGqlDoc(GALLERY_INDEX_QUERY_TEXT);
const galleryPageQuery = lazyGqlDoc(GALLERY_PAGE_QUERY_TEXT);

interface PagePayload {
  pages?: {
    images?: GalleryImage[] | null;
  };
}

/**
 * Runs one reader query without Apollo's cache.
 *
 * @typeParam T - Expected data shape
 * @param query - GraphQL document
 * @param variables - Query variables
 * @returns The query data, or undefined when nothing came back
 */
async function queryReader<T>(
  query: unknown,
  variables: Record<string, unknown>
): Promise<T | undefined> {
  return requirePluginApi()
    .utils.StashService.getClient()
    .query({ query, variables, fetchPolicy: "no-cache" })
    .then((res) => res?.data as T | undefined);
}

/**
 * Reads one page of full image details using a Stash list filter.
 *
 * @param filter - Find filter carrying page, page size and sort
 * @param imageFilter - Image filter carrying criteria and gallery scope
 * @param galleryId - Gallery whose files are attached to each image
 * @param files - Gallery files for footer fallback names
 * @returns Reader pages and lightbox images for this page
 */
export async function fetchImagesPage(
  filter: Record<string, unknown>,
  imageFilter: Record<string, unknown> | null | undefined,
  galleryId = "",
  files?: Array<{ path?: string }> | null
): Promise<MangaReaderPageChunk> {
  const query = galleryPageQuery();
  if (!query) throw new Error("[mangaReader] no page query document");
  const data = await queryReader<PagePayload>(query, {
    filter,
    image_filter: imageFilter || {},
  });
  const images = data?.pages?.images || [];
  return {
    pages: pagesFromGalleryImages(images),
    images: lightboxImagesFromGalleryImages(images, galleryId, files),
  };
}

interface GalleryIndexPayload extends PagePayload {
  findGallery?: {
    id?: string;
    files?: Array<{ path?: string }> | null;
    custom_fields?: unknown;
    chapters?: Array<{ title?: string; image_index?: number }>;
  };
}

async function fetchGalleryIndexPaged(
  galleryId: string,
  filter: Record<string, unknown>,
  imageFilter: Record<string, unknown>,
  canonical: boolean,
  chunkSize: number
): Promise<GalleryAnswer> {
  const query = galleryIndexQuery();
  if (!query) throw new Error("[mangaReader] no gallery index query document");
  const data = await queryReader<GalleryIndexPayload>(query, {
    galleryId,
    filter,
    image_filter: imageFilter,
  });
  const list = data?.pages?.images || [];
  const meta = data?.findGallery;
  const baseFilter = { ...filter };
  const paging: MangaReaderPaging = {
    chunkSize,
    total: list.length,
    complete: true,
    loaded: new Set<number>(),
    loading: new Map<number, Promise<boolean>>(),
    fetchChunk: async (chunk) => {
      const pageFilter = {
        ...baseFilter,
        page: chunk + 1,
        per_page: chunkSize,
      };
      return fetchImagesPage(pageFilter, imageFilter, galleryId, meta?.files);
    },
  };
  const answer = galleryAnswerFrom(data, galleryId, canonical);
  answer.paging = paging;
  return answer;
}

const PHYSICAL_INDEX_QUERY_TEXT = [
  "query MangaReaderPhysicalIndex($galleryId: ID!) {",
  "  findGallery(id: $galleryId) {",
  "    id",
  "    folder {",
  "      id",
  "      path",
  "    }",
  "    files {",
  "      id",
  "      path",
  "    }",
  "    custom_fields",
  "    chapters {",
  "      title",
  "      image_index",
  "    }",
  "  }",
  "  all: findImages(",
  "    image_filter: { galleries: { value: [$galleryId], modifier: INCLUDES } }",
  '    filter: { per_page: -1, sort: "path", direction: ASC }',
  "  ) {",
  "    images {",
  "      id",
  "      title",
  "      paths {",
  "        image",
  "      }",
  "      visual_files {",
  "        __typename",
  "        ... on ImageFile {",
  "          id",
  "          path",
  "          width",
  "          height",
  "          parent_folder {",
  "            id",
  "          }",
  "          zip_file {",
  "            id",
  "          }",
  "        }",
  "      }",
  "    }",
  "  }",
  "}",
].join("\n");

let physicalIndexQuery: unknown = null;

interface PhysicalIndexPayload {
  findGallery?: {
    id?: string | number;
    folder?: { id?: string | number; path?: string } | null;
    files?: { id?: string | number; path?: string }[];
    custom_fields?: unknown;
    chapters?: Array<{ title?: string; image_index?: number }>;
  } | null;
  all?: {
    images?: Array<{
      id?: string | number;
      title?: string | null;
      paths?: { image?: string } | null;
      visual_files?: Array<{
        __typename?: string;
        id?: string | number;
        path?: string;
        width?: number;
        height?: number;
        parent_folder?: { id?: string | number } | null;
        zip_file?: { id?: string | number } | null;
      }>;
    }>;
  };
}

function physicalImage(
  file: GalleryFileEntry,
  detail: { title?: string; paths?: { image?: string } | null } | undefined,
  back: LightboxImage["galleries"][number]
): LightboxImage {
  const url = detail?.paths?.image || "";
  return {
    id: file.imageId,
    title: detail?.title ?? file.title ?? "",
    paths: { image: url ? url + "#" + file.fileId : url },
    galleries: [back],
    visual_files: [
      {
        __typename: "ImageFile",
        path: file.path,
        width: file.width,
        height: file.height,
      },
    ],
  };
}

async function fetchPhysicalIndexPaged(
  galleryId: string,
  chunkSize: number
): Promise<GalleryAnswer | null> {
  if (!physicalIndexQuery) {
    physicalIndexQuery = lazyGqlDoc(PHYSICAL_INDEX_QUERY_TEXT)();
  }
  const query = physicalIndexQuery;
  if (!query) return null;
  const data = await queryReader<PhysicalIndexPayload>(query, { galleryId });
  const meta = data?.findGallery;
  const scope = galleryScopeOf(meta);
  const detailById = new Map<
    string,
    { title: string; paths?: { image?: string } | null }
  >();
  const entries: GalleryFileEntry[] = [];
  for (const image of data?.all?.images || []) {
    const imageId = image.id ? String(image.id) : "";
    if (!imageId) continue;
    detailById.set(imageId, {
      title: String(image.title ?? ""),
      paths: image.paths,
    });
    for (const file of image.visual_files || []) {
      if (file.__typename !== "ImageFile") continue;
      const path = String(file.path || "");
      entries.push({
        fileId: String(file.id),
        imageId,
        path,
        basename: path.slice(path.lastIndexOf("/") + 1),
        width: typeof file.width === "number" ? file.width : 0,
        height: typeof file.height === "number" ? file.height : 0,
        title: "",
        imageUrl: "",
        thumbnail: "",
        preview: "",
        parentFolderId: file.parent_folder?.id
          ? String(file.parent_folder.id)
          : null,
        zipFileId: file.zip_file?.id ? String(file.zip_file.id) : null,
      });
    }
  }
  const list = filesInScope(entries, scope);
  if (list.files.length === 0) return null;

  const back = toLightboxGallery({
    id: meta?.id ?? galleryId,
    title: undefined,
    files: meta?.files,
    folder: meta?.folder,
  });
  const pages: MangaReaderPage[] = list.files.map((file) => ({
    id: file.fileId,
    imageId: file.imageId,
    width: file.width,
    height: file.height,
    url: detailById.get(file.imageId)?.paths?.image || "",
  }));
  const images = list.files.map((file) => physicalImage(file, undefined, back));
  const paging: MangaReaderPaging = {
    chunkSize,
    total: list.files.length,
    complete: true,
    loaded: new Set<number>(),
    loading: new Map<number, Promise<boolean>>(),
    fetchChunk: async (chunk) => {
      const files = list.files.slice(
        chunk * chunkSize,
        (chunk + 1) * chunkSize
      );
      return {
        pages: files.map((file) => ({
          id: file.fileId,
          imageId: file.imageId,
          width: file.width,
          height: file.height,
          url: detailById.get(file.imageId)?.paths?.image || "",
        })),
        images: files.map((file) =>
          physicalImage(file, detailById.get(file.imageId), back)
        ),
      };
    },
  };
  return {
    pages,
    images,
    customFields: meta?.custom_fields || {},
    physical: true,
    canonical: true,
    stashChapters: meta?.chapters || [],
    pathIds: (data?.all?.images || []).map((image) => String(image.id)),
    fileScope: scope,
    fileTotal: list.total,
    paging,
  };
}

/**
 * Reads a gallery's lightweight index and lazy page chunks.
 *
 * @param galleryId - Gallery id
 * @param order - Sort order Stash is showing
 * @param canonical - Whether this is the canonical path list
 * @param chunkSize - Pages per chunk
 * @returns The paged gallery answer
 */
export async function fetchGalleryPaged(
  galleryId: string,
  order: MangaReaderOrder,
  canonical: boolean,
  chunkSize: number
): Promise<GalleryAnswer> {
  if (
    chapterManagementActiveFor(galleryId) &&
    canonical &&
    isPathAscending(order)
  ) {
    const physical = await fetchPhysicalIndexPaged(galleryId, chunkSize);
    if (physical) return physical;
  }
  const filter = {
    page: 1,
    per_page: -1,
    sort: order.sort,
    direction: order.direction,
  };
  const imageFilter = {
    galleries: { value: [galleryId], modifier: "INCLUDES" },
  };
  return fetchGalleryIndexPaged(
    galleryId,
    filter,
    imageFilter,
    canonical,
    chunkSize
  );
}

/**
 * Reads a filtered gallery list's lightweight index and lazy page chunks.
 *
 * @param galleryId - Gallery id
 * @param filter - Full filtered find filter
 * @param imageFilter - Effective Stash image filter
 * @param chunkSize - Pages per chunk
 * @returns The paged gallery answer
 */
export async function fetchFilteredGalleryPaged(
  galleryId: string,
  filter: Record<string, unknown>,
  imageFilter: Record<string, unknown>,
  chunkSize: number
): Promise<GalleryAnswer> {
  return fetchGalleryIndexPaged(
    galleryId,
    filter,
    imageFilter,
    false,
    chunkSize
  );
}

/**
 * Whether the lightbox is busy: fetching the page it is on, or swapping to another.
 *
 * It renders a spinner in place of everything else while it is, so "no header and no
 * carousel" is this rather than a change in its markup. The reader waits it out
 * instead of concluding anything — the screen it drew a moment ago is still the right
 * one, and the lightbox will be back.
 *
 * @param lightbox - The lightbox element to check
 * @returns True while the lightbox is showing its loading spinner
 */
export function lightboxIsLoading(lightbox: Element): boolean {
  // Stash's busy spinner is a direct child of the lightbox; the reader's copied
  // LoadingIndicators sit deeper in its own overlay and page boxes.
  return lightbox.querySelector(":scope > ." + CLASS_LOADING) !== null;
}
