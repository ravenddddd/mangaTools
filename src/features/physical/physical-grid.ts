/**
 * The gallery's Images tab, drawn by its physical files.
 *
 * Stash's image list is `SELECT DISTINCT images.id`: content that appears four
 * times in one archive is one card, at one position. With "physical pages" on,
 * this module replaces the list the two views receive (the grid and the wall) with
 * the file occurrences the gallery actually holds, and patches the card link so
 * each occurrence points at its real image.
 *
 * **Why `ImageList` and not `ImageCardGrid`.** `ImageList` is the one component
 * both display modes are rendered from, and it is the one that builds the
 * lightbox's own image list — so replacing its `images` fixes the grid, the wall
 * *and* the list Stash hands to the lightbox in one place. `ImageCardGrid` would
 * have covered only the grid.
 *
 * **The page numbers stay Stash's, capped by the files.** `FilteredImageList`
 * fetches image pages and `useEnsureValidPage` clamps the page number to the image
 * page count. Adding physical pages beyond that count would make them unreachable,
 * so the files are divided into the same number of pages, or fewer when they fill
 * fewer. Pages 1 to P−1 hold the chosen page size and the last page takes the
 * remainder, however long. The outer `Pagination` patch trims Stash's page count
 * to this plan too, so it never offers a later page the plan would clamp back.
 *
 * **Rendering is still Stash's.** The occurrence entries are clones of the image
 * objects Stash would have rendered, with a synthetic id (unique React key) and
 * the occurrence's own file in `visual_files`. Live metadata from the list's own
 * images replaces the cached clone when available. The real image id is put back
 * for the card's link by the `ImageCard` patch.
 *
 * **Selection follows the physical page.** Stash's `useListSelect` looks image
 * ids up in its deduplicated page array. That array is swapped in place for the
 * physical page's distinct real images while expanded and restored afterwards, so
 * selection, select-all and the image dialogs see the images on screen.
 *
 * Down, never sideways: this reads the shared `gallery-files` module and Stash's
 * libraries, and nothing from the reader half.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import {
  type GalleryFileEntry,
  type GalleryFileList,
  fetchGalleryFilesForGallery,
  fetchGalleryScope,
  fetchImageCards,
  firstFileByImage,
} from "@/core/gallery-files";
import type { MangaToolsIntl } from "@/core/plugin-api";
import { useIntl } from "@/native/stash";
import { currentGalleryImagesId } from "@/core/location";
import { useGlobalVersion, watchImageLists } from "@/core/store";
import { noteFired, noteOnce, registerPatch } from "@/core/patches";
import {
  PhysicalPagesButton,
  isPhysicalView,
  type MangaToolsPhysicalFilter,
} from "./physical-button";
import { physicalPageMode } from "@/core/fields";

const cache = new Map<string, GalleryFileList>();
const inFlight = new Map<string, Promise<GalleryFileList>>();
const IMAGE_CARDS_CACHE_LIMIT = 16;
const imageCardsCache = new Map<
  string,
  Record<string, Record<string, unknown>>
>();
const imageCardsInFlight = new Map<
  string,
  Promise<Record<string, Record<string, unknown>>>
>();
/** Whether the list patch is currently showing the physical expansion. */
let physicalExpansionActive = false;
/** Bumped by an invalidation, so a load that started before it cannot re-cache. */
let cacheGeneration = 0;
/** The ImageList patch, told that its list is gone and it has to read again. */
const listeners = new Set<() => void>();
let gridRevision = 0;
const gridRevisionListeners = new Set<() => void>();

function notifyGridRevision(): void {
  gridRevision += 1;
  gridRevisionListeners.forEach((fn) => {
    fn();
  });
}

function subscribeGridRevision(fn: () => void): () => void {
  gridRevisionListeners.add(fn);
  return () => {
    gridRevisionListeners.delete(fn);
  };
}

function gridRevisionSnapshot(): number {
  return gridRevision;
}

function setPhysicalExpansionActive(active: boolean): void {
  if (physicalExpansionActive === active) return;
  physicalExpansionActive = active;
  notifyGridRevision();
}

/**
 * Forgets every gallery's file list, and tells whatever is drawing one.
 *
 * **Stash's own image deletion is the caller.** Deleting images evicts them from
 * Apollo and the list refetches — but this module's cache holds the gallery's
 * *files*, keyed by gallery, and nothing in that refetch touches it: the list was
 * expanded from the stale files and the deleted pages stayed on screen until a
 * full page reload. The cache is not revalidated on its own (see load), so a
 * mutation that changes membership is its invalidation.
 */
export function forgetPhysicalGrids(): void {
  cacheGeneration += 1;
  cache.clear();
  inFlight.clear();
  imageCardsCache.clear();
  imageCardsInFlight.clear();
  listeners.forEach((fn) => {
    fn();
  });
  notifyGridRevision();
}

watchImageLists(forgetPhysicalGrids);

/**
 * Runs `fn` whenever the file lists are forgotten; returns the way to stop.
 *
 * @param fn - Listener called after every invalidation.
 * @returns A function that stops listening.
 */
export function watchPhysicalGrids(fn: () => void): () => void {
  listeners.add(fn);

  return () => {
    listeners.delete(fn);
  };
}

/**
 * How many galleries' file lists are kept, matching the reader's gallery cache
 * (`CACHE_LIMIT` in reader-gallery.ts).
 *
 * Each entry is the light planning list only: ids, paths and file geometry. Card
 * metadata comes from a separate bounded cache for the page on screen, so a
 * session over a long series does not keep every image's full object alive.
 */
const GRID_CACHE_LIMIT = 8;

/**
 * Records a grid, evicting the oldest insertions past the cap.
 *
 * Exported for the unit tests: the cap is otherwise invisible from
 * outside the module, and a cache with no cap is a leak no assertion would catch.
 *
 * @param into - The cache map to record the grid in.
 * @param galleryId - The gallery the grid belongs to.
 * @param grid - The grid value to cache.
 * @param limit - Maximum number of entries kept in the map.
 * @typeParam T - Type of the cached grid values.
 */
export function rememberPhysicalGrid<T>(
  into: Map<string, T>,
  galleryId: string,
  grid: T,
  limit = GRID_CACHE_LIMIT
): void {
  into.set(galleryId, grid);
  while (into.size > limit) {
    const oldest = into.keys().next();
    if (oldest.done) break;
    into.delete(oldest.value);
  }
}

/**
 * Puts a gallery's files in the cache without reading them.
 *
 * **The unit tests' way in, and their only caller.** The list's file read is
 * asynchronous, and a test that had to wait for it would be scheduling timers
 * against every other section's; a seeded grid lets the list render expanded on
 * its first pass, which is what the count line's assertions need. `load` is what
 * fills this cache in a browser.
 *
 * @param galleryId - The gallery the grid belongs to.
 * @param grid - The file list to cache for the gallery.
 */
export function primePhysicalGrid(
  galleryId: string,
  grid: GalleryFileList
): void {
  rememberPhysicalGrid(cache, galleryId, grid);
}

/**
 * Reads a gallery's physical list, once per gallery until it is invalidated.
 *
 * Not revalidated on its own: the list changes only when image membership does,
 * and that is a mutation — see forgetPhysicalGrids, which Stash's image deletion
 * calls. A load already in flight when that happens must not put the pre-deletion
 * list back, hence the generation.
 */
function load(galleryId: string): Promise<GalleryFileList> {
  const cached = cache.get(galleryId);
  if (cached) return Promise.resolve(cached);

  const waiting = inFlight.get(galleryId);
  if (waiting) return waiting;

  const generation = cacheGeneration;
  let promise: Promise<GalleryFileList>;
  promise = fetchGalleryFilesForGallery(
    galleryId,
    fetchGalleryScope(galleryId),
    false
  )
    .then((list) => {
      if (generation === cacheGeneration) {
        rememberPhysicalGrid(cache, galleryId, list);
        notifyGridRevision();
      }
      // Only this load's own entry: an invalidation may already have cleared it
      // and a newer load put its own promise there.
      if (inFlight.get(galleryId) === promise) inFlight.delete(galleryId);
      return list;
    })
    .catch((error: unknown) => {
      if (inFlight.get(galleryId) === promise) inFlight.delete(galleryId);
      console.error(
        "[mangaTools] could not read this gallery's files, so its grid keeps " +
          "the deduplicated list:",
        error
      );
      return { files: [], total: 0 };
    });

  inFlight.set(galleryId, promise);
  return promise;
}

function imageCardsKey(ids: string[]): string {
  return Array.from(new Set(ids)).sort().join(",");
}

function rememberImageCards(
  key: string,
  cards: Record<string, Record<string, unknown>>
): void {
  imageCardsCache.delete(key);
  rememberPhysicalGrid(imageCardsCache, key, cards, IMAGE_CARDS_CACHE_LIMIT);
}

function loadImageCards(
  key: string
): Promise<Record<string, Record<string, unknown>>> {
  const cached = imageCardsCache.get(key);
  if (cached) {
    imageCardsCache.delete(key);
    imageCardsCache.set(key, cached);
    return Promise.resolve(cached);
  }
  const pending = imageCardsInFlight.get(key);
  if (pending) return pending;

  const generation = cacheGeneration;
  let request: Promise<Record<string, Record<string, unknown>>>;
  request = fetchImageCards(key.split(",")).then(
    (cards) => {
      if (imageCardsInFlight.get(key) === request) {
        imageCardsInFlight.delete(key);
      }
      if (generation === cacheGeneration && Object.keys(cards).length > 0) {
        rememberImageCards(key, cards);
      }
      return cards;
    },
    (error: unknown) => {
      if (imageCardsInFlight.get(key) === request) {
        imageCardsInFlight.delete(key);
      }
      console.error(
        "[mangaTools] could not read this page's image metadata:",
        error
      );
      return {};
    }
  );
  imageCardsInFlight.set(key, request);
  return request;
}

const EMPTY_CARDS: Record<string, Record<string, unknown>> = {};

/** Card metadata for the image ids on the current physical page. */
function useImageCards(
  ids: string[],
  revision: number
): Record<string, Record<string, unknown>> {
  const key = React.useMemo(() => imageCardsKey(ids), [ids]);
  const [, setTick] = React.useState(0);

  React.useEffect(() => {
    if (!key || imageCardsCache.has(key)) return;
    let alive = true;
    void loadImageCards(key).then(() => {
      if (alive) setTick((tick) => tick + 1);
    });
    return () => {
      alive = false;
    };
  }, [key, revision]);

  return imageCardsCache.get(key) ?? EMPTY_CARDS;
}

/**
 * Stash's page count, with the files laid into it at the chosen page size.
 *
 * `imagePages` is **Stash's own count**, taken from the `pageCount` prop.
 *
 * The page size is the reader's, exactly: pages 1 … P−1 hold `userPerPage` files
 * and the **last page takes the remainder**. Stash's count is the ceiling
 * (`useEnsureValidPage` clamps higher pages away), and the files cap it, since a
 * page they cannot fill would be empty.
 *
 * @param imagePages - Stash's own deduplicated page count.
 * @param userPerPage - The page size chosen for the reader.
 * @param fileCount - The number of physical files in the gallery.
 * @returns The planned page count and the per-page file size.
 */
export function physicalPagePlan(
  imagePages: number,
  userPerPage: number,
  fileCount: number
): {
  /** Number of pages in the plan */
  pages: number;
  /** Files held by each page, at least 1 */
  perPage: number;
} {
  const perPage = Math.max(1, userPerPage);
  const stashed = Math.max(1, Math.floor(imagePages) || 1);
  const fillable = Math.max(1, Math.ceil(Math.max(0, fileCount) / perPage));
  return { pages: Math.min(stashed, fillable), perPage };
}

/**
 * The `totalItems` that gives Stash's pagination the physical plan's page count
 *
 * @param totalItems - Stash's deduplicated item total.
 * @param itemsPerPage - Stash's page size.
 * @param fileCount - The number of physical files in the gallery.
 * @returns The item total that yields the physical plan's page count.
 */
export function physicalPaginationTotal(
  totalItems: number,
  itemsPerPage: number,
  fileCount: number
): number {
  const perPage = Math.max(1, Number(itemsPerPage) || 100);
  const total = Math.max(0, Number(totalItems) || 0);
  const totalPages = Math.ceil(total / perPage);
  if (totalPages === 0) return total;
  const plan = physicalPagePlan(totalPages, perPage, fileCount);
  return plan.pages === totalPages ? total : plan.pages * perPage;
}

/**
 * The first and last numbers of one physical page's "N–M of T" line.
 *
 * Stash's own arithmetic (`PaginationIndex` in `List/Pagination.tsx`) with the
 * file total in place of the deduplicated one. Kept beside the plan because the
 * two have to agree: a page the plan clamps to must not report another page's
 * range, and the last page takes the whole remainder, so its M is the file total.
 *
 * @param page - The one-based page number shown.
 * @param perPage - Files held by each page except the last.
 * @param total - The total number of physical files.
 * @param pages - The total number of pages in the plan.
 * @returns The one-based first and last file numbers shown on the page.
 */
export function physicalIndexRange(
  page: number,
  perPage: number,
  total: number,
  pages: number
): {
  /** First file number shown on the page, one-based and capped at `total` */
  first: number;
  /** Last file number shown on the page */
  last: number;
} {
  const size = Math.max(1, Math.floor(perPage) || 1);
  const count = Math.max(0, Math.floor(total) || 0);
  const at = Math.max(1, Math.floor(page) || 1);
  const first = Math.min((at - 1) * size + 1, count);
  const lastPage = at >= Math.max(1, Math.floor(pages) || 1);
  return { first, last: lastPage ? count : Math.min(first + size - 1, count) };
}

/**
 * The line's text, formatted the way Stash formats it.
 *
 * `formatNumber` is react-intl's own formatter, which the interface did not need
 * until this line: the plugin's catalogs are plain lookups with no number
 * formatting.
 *
 * @param intl - The plugin's intl object used to format numbers.
 * @param page - The one-based page number shown.
 * @param perPage - Files held by each page except the last.
 * @param total - The total number of physical files.
 * @param pages - The total number of pages in the plan.
 * @returns The formatted "N-M of T" line.
 */
export function physicalIndexText(
  intl: MangaToolsIntl,
  page: number,
  perPage: number,
  total: number,
  pages: number
): string {
  const range = physicalIndexRange(page, perPage, total, pages);
  const count = Math.max(0, Math.floor(total) || 0);
  return `${intl.formatNumber(range.first)}-${intl.formatNumber(range.last)} of ${intl.formatNumber(count)}`;
}

/**
 * The line above an image list. Stash draws it in `FilteredImageList`, one
 * level above the `ImageList` this module patches, from the query's
 * deduplicated total, which is why it cannot be fixed through props.
 */
const INDEX_SELECTOR = ".pagination-index-container .paginationIndex";

/** What this module wrote into one line, and what Stash had there before. */
interface IndexOwnership {
  owned: string;
  stashed: string;
}

const indexOwnership = new WeakMap<Element, IndexOwnership>();

/** The line's own text: its first child is the text node React draws. */
function indexTextOf(span: Element): string {
  const first = span.firstChild;
  if (first && first.nodeType === 3 && first.nodeValue != null) {
    return first.nodeValue;
  }
  return span.textContent || "";
}

/**
 * Replaces the line's own text and nothing else.
 *
 * The span is `{text}<br/>{byline}`, so the whole span must not be rewritten:
 * setting `textContent` would take the `<br>` and the byline with it, and React
 * would go on believing both were there. The fallback is for the unit tests'
 * DOM stub, which has no text nodes.
 */
function writeIndexText(span: Element, text: string): void {
  const first = span.firstChild;
  if (first && first.nodeType === 3) {
    first.nodeValue = text;
  } else {
    span.textContent = text;
  }
}

/**
 * Writes the physical numbers into the "N–M of T" line, keeping Stash's.
 *
 * Returns whether there was a line to write: it is drawn only once the list's
 * cached result has loaded, and the caller runs this on every render because
 * *when* it appears is not a change in the list's own values.
 *
 * **The line is Stash's until this module writes it, and the text found there is
 * remembered.** React rewrites that text node itself on a page turn or a filter
 * change (this module only ever writes after the commit), so a text that is not
 * the one written here is Stash's current answer and becomes the new one to go
 * back to.
 *
 * @param text - The physical "N-M of T" line to write.
 * @returns true when there was a line to write.
 */
export function rewritePhysicalIndex(text: string): boolean {
  const span = document.querySelector(INDEX_SELECTOR);
  if (!span) return false;

  const current = indexTextOf(span);
  const known = indexOwnership.get(span);
  if (!known) {
    writeIndexText(span, text);
    indexOwnership.set(span, { owned: text, stashed: current });
    return true;
  }

  const stashed = current === known.owned ? known.stashed : current;
  if (current !== known.owned || text !== known.owned) {
    writeIndexText(span, text);
    known.owned = text;
    known.stashed = stashed;
  }
  return true;
}

/**
 * Puts Stash's own line back once the expansion no longer applies — a sort that
 * has no physical order, a search, the setting turned off.
 *
 * Only if the line still says what this module wrote: React may already have
 * rewritten it with fresh numbers, and those are the ones to keep.
 *
 * @returns true when Stash's text was restored.
 */
export function restorePhysicalIndex(): boolean {
  const span = document.querySelector(INDEX_SELECTOR);
  if (!span) return false;

  const known = indexOwnership.get(span);
  if (!known) return false;
  indexOwnership.delete(span);

  const current = indexTextOf(span);
  if (current !== known.owned) return false;

  writeIndexText(span, known.stashed);
  return true;
}

/** The props this module reads off `ImageList`, which Stash types only as `any`. */
interface ImageListProps {
  filter?: MangaToolsPhysicalFilter & {
    currentPage?: number;
    itemsPerPage?: number;
  };
  images?: Occurrence[];
  /** Written back to the wrapped list as the occurrence total; not read here. */
  totalCount?: number;
  pageCount?: number;
  selectedIds?: Set<string>;
  /** Called when a physical image selection changes. */
  onSelectChange?: (id: string, selected: boolean, shiftKey: boolean) => void;
}

/** One card, in the shape Stash's list and cards read. */
interface Occurrence {
  id: string;
  paths: { thumbnail: string; preview: string; image: string };
  visual_files: Array<{
    __typename: string;
    id: string;
    path: string;
    width: number;
    height: number;
  }>;
  [key: string]: unknown;
}

const OCCURRENCE_SEPARATOR = "::";

function occurrenceId(imageId: string, fileId: string): string {
  return imageId + OCCURRENCE_SEPARATOR + fileId;
}

function realImageId(id: string): string {
  return id.split(OCCURRENCE_SEPARATOR)[0];
}

function withFragment(url: string, fileId: string): string {
  // Unique for Stash's React keys, never sent to the server. See fetchPhysicalGallery.
  return url ? url + "#" + fileId : url;
}

function fileVisual(
  file: GalleryFileEntry
): Occurrence["visual_files"][number] {
  return {
    __typename: "ImageFile",
    id: file.fileId,
    path: file.path,
    width: file.width,
    height: file.height,
  };
}

/** The fields an occurrence and a real image share, from live metadata or the grid's clone. */
function imageBaseOf(
  file: GalleryFileEntry,
  liveImage?: Record<string, unknown>
): Occurrence {
  const image = (liveImage ?? file.image ?? {}) as Record<string, unknown>;
  const paths = (image.paths || {}) as {
    thumbnail?: string;
    preview?: string;
    image?: string;
  };

  return {
    ...image,
    id: file.imageId,
    title: liveImage ? (image.title ?? "") : (image.title ?? file.title),
    paths: {
      thumbnail: paths.thumbnail || file.thumbnail,
      preview: paths.preview || file.preview,
      image: paths.image || file.imageUrl,
    },
    visual_files: (image.visual_files as Occurrence["visual_files"]) || [
      fileVisual(file),
    ],
    tags: image.tags || [],
    performers: image.performers || [],
    galleries: image.galleries || [],
    studio: image.studio || null,
    organized: !!image.organized,
    o_counter: image.o_counter || 0,
  };
}

/** A file occurrence as a card — the image's own object, with the file swapped in. */
function occurrenceOf(
  file: GalleryFileEntry,
  liveImage?: Record<string, unknown>
): Occurrence {
  const base = imageBaseOf(file, liveImage);
  return {
    ...base,
    // Unique across occurrences of the same image, which is what React keys and
    // the grid's selection bookkeeping need. The ImageCard patch turns it back
    // into the real image id for the card's link.
    id: occurrenceId(file.imageId, file.fileId),
    paths: {
      ...base.paths,
      image: withFragment(base.paths.image, file.fileId),
    },
    visual_files: [fileVisual(file)],
  };
}

/**
 * A real image entry for Stash's selection and its image dialogs. It carries
 * `visual_files` because DeleteImagesDialog reads their paths.
 */
type RealImage = Occurrence;

function realImageOf(
  file: GalleryFileEntry,
  liveImage?: Record<string, unknown>
): RealImage {
  return { ...imageBaseOf(file, liveImage), id: file.imageId };
}

/** One physical page, as the list needs it. */
export interface PhysicalPage {
  /** Occurrence cards for this page, in path order. */
  images: Occurrence[];
  /** Real image objects for this page, one per distinct image in first-occurrence order. */
  realImages: RealImage[];
  /** Selection ids: the selected images' ids plus the occurrence ids shown for them. */
  selectedIds: Set<string>;
  /**
   * Called when a physical image selection changes.
   *
   * @param id - The real image id whose selection changed.
   * @param selected - Whether the image is now selected.
   * @param shiftKey - Whether shift was held, for range selection.
   */
  onSelectChange?: (id: string, selected: boolean, shiftKey: boolean) => void;
  /** Every file in the gallery — the pagination's total */
  total: number;
  /** What one page of this gallery holds */
  perPage: number;
  /** How many pages the files come to (never more than Stash's) */
  pages: number;
  /** The page actually rendered, clamped to `pages` */
  page: number;
}

function pageSizeOf(value: unknown): number {
  return Math.max(1, Number(value) || 100);
}

function physicalPageParts(
  filter: ImageListProps["filter"],
  pageCount: ImageListProps["pageCount"],
  grid: GalleryFileList
): {
  files: GalleryFileEntry[];
  plan: { pages: number; perPage: number };
  page: number;
} | null {
  if (!isPhysicalView(filter)) return null;
  if (!grid || grid.files.length === 0) return null;

  const userPerPage = pageSizeOf(filter?.itemsPerPage);
  const imagePages = Number(pageCount) || 1;
  const plan = physicalPagePlan(imagePages, userPerPage, grid.total);
  const wanted = Number(filter?.currentPage) || 1;
  const page = Math.min(Math.max(1, wanted), plan.pages);
  const range = physicalIndexRange(page, plan.perPage, grid.total, plan.pages);
  return { files: grid.files.slice(range.first - 1, range.last), plan, page };
}

function physicalPageImageIds(
  filter: ImageListProps["filter"],
  pageCount: ImageListProps["pageCount"],
  grid: GalleryFileList
): string[] {
  const parts = physicalPageParts(filter, pageCount, grid);
  return parts ? Array.from(firstFileByImage(parts.files).keys()) : [];
}

/**
 * The physical list for this render, or null to leave Stash's list alone.
 *
 * Pure on purpose — the gallery comes in as a grid rather than out of the cache —
 * so the unit tests can drive it with a fixture, and so the only thing the patch
 * adds is "is the setting on, and which gallery is this".
 *
 * Returns the page's own data rather than a merged props object. The patch memoizes
 * this, and a merged object would carry every other prop — including ones whose
 * identity changes every render — back into `ImageList`.
 *
 * @param props - The props Stash handed the `ImageList` component.
 * @param grid - The gallery's physical file list.
 * @param cards - Card metadata keyed by image id for the current page.
 * @returns The physical page data, or null when Stash's list should stand.
 */
export function expandPhysicalPage(
  props: ImageListProps,
  grid: GalleryFileList,
  cards?: Record<string, Record<string, unknown>>
): PhysicalPage | null {
  const parts = physicalPageParts(props.filter, props.pageCount, grid);
  if (!parts) return null;

  const { files, plan, page } = parts;
  const live = new Map<string, Record<string, unknown>>();
  for (const image of props.images || []) {
    const id = realImageId(image.id);
    if (id) live.set(id, image as Record<string, unknown>);
  }
  const metadataOf = (imageId: string) => live.get(imageId) ?? cards?.[imageId];
  const images = files.map((file) =>
    occurrenceOf(file, metadataOf(file.imageId))
  );

  const realImages = Array.from(firstFileByImage(files).values(), (file) =>
    realImageOf(file, metadataOf(file.imageId))
  );

  // Selection is by image: keep Stash's selected image ids so selection mode
  // survives a page with no occurrence of them, and add this page's occurrences
  // so their cards show as selected.
  const selectedIds = props.selectedIds;
  const selected = new Set<string>(selectedIds || []);
  if (selectedIds) {
    files.forEach((file, index) => {
      if (selectedIds.has(file.imageId)) selected.add(images[index].id);
    });
  }

  const onSelectChange = props.onSelectChange;
  const change = onSelectChange
    ? (synthetic: string, chosen: boolean, shiftKey: boolean) => {
        onSelectChange(realImageId(synthetic), chosen, shiftKey);
      }
    : undefined;

  return {
    images,
    realImages,
    selectedIds: selected,
    onSelectChange: change,
    total: grid.total,
    perPage: plan.perPage,
    pages: plan.pages,
    page,
  };
}

function useGridRevision(): number {
  return React.useSyncExternalStore(
    subscribeGridRevision,
    gridRevisionSnapshot,
    gridRevisionSnapshot
  );
}

/**
 * Loads the gallery's physical list for a patched component, and re-renders
 * once it is in hand or invalidated.
 */
function usePhysicalGrid(
  galleryId: string,
  revision: number
): GalleryFileList | undefined {
  React.useEffect(() => {
    if (!galleryId || cache.has(galleryId)) return;
    void load(galleryId);
  }, [galleryId, revision]);

  return galleryId ? cache.get(galleryId) : undefined;
}

/**
 * The `ImageList` patch: load the gallery's files, then hand Stash's own list an
 * occurrence-based one for the same page.
 *
 * A hook is used here rather than a plain props rewrite because the fetch is
 * asynchronous: the first render shows Stash's deduplicated list, and the state
 * bump redraws it once the files are in hand.
 */
function registerListPatch(): void {
  registerPatch("instead", "ImageList", (...args: unknown[]) => {
    noteFired("ImageList");
    useGlobalVersion();

    const props = args[0] as ImageListProps;
    const next = args[args.length - 1] as (p: ImageListProps) => unknown;

    // The Images tab's gallery whether or not the expansion is in force: a mode
    // turned off while the tab is open still has to hand the count line back.
    const routeGalleryId = currentGalleryImagesId();
    const mode = physicalPageMode();
    const galleryId = mode ? routeGalleryId : "";
    const revision = useGridRevision();
    const grid = usePhysicalGrid(galleryId, revision);

    // **Memoized, and this is not an optimisation.** `ImageList` hands its
    // `images` to `useLightbox`, whose effect calls `setLightboxState` whenever
    // that array's identity changes — and `ImageList` is a consumer of the
    // lightbox context, so a fresh array on every render is an update loop that
    // freezes the page the moment the lightbox opens. The dependencies are the
    // values the expansion reads, not `props` (whose identity is new each render).
    const filter = props.filter;
    const sortBy = filter?.sortBy;
    const sortDirection = filter?.sortDirection;
    const currentPage = filter?.currentPage;
    const itemsPerPage = filter?.itemsPerPage;
    // The three values below are read by the expansion and must be dependencies:
    // a search term or a criterion turns the expansion *off* (Stash's filtered
    // results are the honest ones), and `pageCount` is the page count it plans
    // with. Omitted, a filter change leaves every dependency identical and the
    // memo keeps the answer from the other state — the search is ignored, or a
    // cleared one stays ignored.
    const searchTerm = filter?.searchTerm;
    const criteriaCount = filter?.criteria?.length ?? 0;
    const pageCount = props.pageCount;
    const selectedIds = props.selectedIds;

    // **The selection handler is read through a ref, not a dependency.** It is a
    // plain function in `useListSelect`, so its identity changes whenever the list
    // around this one re-renders — and a changed dependency would rebuild `images`,
    // which is the identity the lightbox watches. The wrapper is stable; the
    // handler it calls is always the current one.
    const selectRef = React.useRef<ImageListProps["onSelectChange"]>(undefined);
    selectRef.current = props.onSelectChange;

    const selectImage = React.useCallback(
      (imageId: string, chosen: boolean, shiftKey: boolean) => {
        selectRef.current?.(imageId, chosen, shiftKey);
      },
      []
    );

    // The array Stash handed this list is quickly replaced with the physical
    // page's images below; keep its pristine copy for the expansion's live
    // metadata so the pure function always sees Stash's own fragments.
    const pristine = React.useRef<{
      source: ImageListProps["images"];
      items: Occurrence[];
    } | null>(null);
    const saved = pristine.current;
    const sourceImages =
      saved && saved.source === props.images ? saved.items : props.images;

    const pageImageIds = React.useMemo(
      () => (mode && grid ? physicalPageImageIds(filter, pageCount, grid) : []),
      [
        mode,
        grid,
        sortBy,
        sortDirection,
        currentPage,
        itemsPerPage,
        searchTerm,
        criteriaCount,
        pageCount,
      ]
    );
    const cardData = useImageCards(pageImageIds, revision);
    const expanded = React.useMemo(
      () =>
        mode && grid
          ? expandPhysicalPage(
              { ...props, images: sourceImages, onSelectChange: selectImage },
              grid,
              cardData
            )
          : null,
      [
        mode,
        grid,
        cardData,
        sourceImages,
        sortBy,
        sortDirection,
        currentPage,
        itemsPerPage,
        searchTerm,
        criteriaCount,
        pageCount,
        selectedIds,
        selectImage,
      ]
    );
    React.useEffect(() => {
      setPhysicalExpansionActive(expanded !== null);
    }, [expanded]);

    // Selection changes rebuild `expanded`, but not which images the page holds.
    // Keep the real-image list identical across those renders so the array swap
    // below only runs when the page layout changes.
    const pageKey = expanded
      ? `${expanded.page}:${expanded.perPage}:${expanded.pages}:${expanded.total}`
      : "";
    const realImages = React.useMemo(
      () => (expanded ? expanded.realImages : null),
      [
        pageKey,
        grid,
        cardData,
        mode,
        sortBy,
        sortDirection,
        currentPage,
        itemsPerPage,
        searchTerm,
        criteriaCount,
        pageCount,
      ]
    );

    // Stash's useListSelect looks ids up in the `items` array it closed over —
    // the same array as props.images. Swap its contents in place (a new array
    // would not reach that closure) for the physical page's real images, then
    // restore it. Layout effect: Stash already rendered with the deduplicated list.
    const parentImages = props.images;
    React.useLayoutEffect(() => {
      if (!realImages || !parentImages || !Array.isArray(parentImages)) return;
      const previous = pristine.current;
      const original =
        previous && previous.source === parentImages
          ? previous.items
          : parentImages.slice();
      pristine.current = { source: parentImages, items: original };
      try {
        parentImages.splice(0, parentImages.length, ...realImages);
      } catch {
        noteOnce(
          "physical-selection",
          "could not give Stash's image list the physical page's images; selection may ignore some occurrences"
        );
        return;
      }
      return () => {
        try {
          parentImages.splice(0, parentImages.length, ...original);
        } catch {
          noteOnce(
            "physical-selection-restore",
            "could not restore Stash's image list after physical-page expansion"
          );
        }
      };
    }, [parentImages, realImages]);

    /**
     * **The "N–M of T" line, which no prop reaches.** Stash draws it in
     * `FilteredImageList`, one level above the `ImageList` this module patches,
     * from the query's deduplicated total; the list is handed
     * `totalCount`/`pageCount` but the line is computed before it. So it is one
     * text node in the DOM, and this is the module that knows the file total.
     *
     * **No dependency array on purpose.** The line appears only once the list's
     * cached result has loaded, and that is not a change in this list's values:
     * an effect keyed on the numbers would miss the first appearance and leave
     * Stash's total until the page turned. React draws its own numbers during the
     * commit and this runs after it, so the physical ones are what paint.
     */
    const intl = useIntl();
    React.useLayoutEffect(() => {
      if (!routeGalleryId) return;
      if (expanded) {
        rewritePhysicalIndex(
          physicalIndexText(
            intl,
            expanded.page,
            expanded.perPage,
            expanded.total,
            expanded.pages
          )
        );
      } else {
        restorePhysicalIndex();
      }
    });

    const rendered = (
      expanded
        ? next({
            ...props,
            images: expanded.images,
            selectedIds: expanded.selectedIds,
            onSelectChange: expanded.onSelectChange,
            totalCount: expanded.total,
            pageCount: expanded.pages,
            filter: {
              ...(props.filter || {}),
              currentPage: expanded.page,
              itemsPerPage: expanded.perPage,
            },
          })
        : next(props)
    ) as React.ReactNode;

    // **The toolbar's own button, and it is rendered whether or not the expansion
    // is in force** — that is the whole point of it: an unpressed button is how a
    // reader finds out the mode is not on.
    return React.createElement(
      React.Fragment,
      null,
      rendered,
      React.createElement(PhysicalPagesButton, {
        filter: props.filter,
        files: grid?.files,
        visible: mode && routeGalleryId !== "",
        onRetry: () => {
          if (galleryId) void load(galleryId);
        },
      })
    );
  });
}

interface PaginationProps {
  itemsPerPage?: number;
  totalItems?: number;
}

function PhysicalPagination(props: {
  props: PaginationProps;
  next: (p: PaginationProps) => unknown;
  galleryId: string;
}): React.ReactNode {
  useGlobalVersion();
  const revision = useGridRevision();
  const grid = usePhysicalGrid(props.galleryId, revision);
  if (!physicalExpansionActive || !grid) {
    return props.next(props.props) as React.ReactNode;
  }

  const current = Number(props.props.totalItems) || 0;
  const total = physicalPaginationTotal(
    current,
    props.props.itemsPerPage ?? 0,
    grid.total
  );
  if (total === current) return props.next(props.props) as React.ReactNode;
  return props.next({
    ...props.props,
    totalItems: total,
  }) as React.ReactNode;
}

/**
 * Keeps Stash's outer pagination on the physical plan's page count: Stash
 * derives it from the deduplicated image total, so a gallery with skipped
 * video files offers a later page the physical list would clamp back to an
 * earlier one.
 */

function registerPaginationPatch(): void {
  registerPatch("instead", "Pagination", (...args: unknown[]) => {
    const props = args[0] as PaginationProps;
    const next = args[args.length - 1] as (p: PaginationProps) => unknown;
    const galleryId = physicalPageMode() ? currentGalleryImagesId() : "";
    if (!galleryId) return next(props);
    return React.createElement(PhysicalPagination, {
      props,
      next,
      galleryId,
    });
  });
}

/** The card's link is `/images/<id>` — the real image, not the occurrence. */
function registerCardPatch(): void {
  registerPatch("before", "ImageCard", (...args: unknown[]) => {
    const props = args[0] as { image?: { id?: string } } | undefined;
    noteFired("ImageCard");

    const image = props?.image;
    if (
      !props ||
      !image ||
      typeof image.id !== "string" ||
      !image.id.includes(OCCURRENCE_SEPARATOR)
    ) {
      return args;
    }

    const out = args.slice();
    out[0] = { ...props, image: { ...image, id: realImageId(image.id) } };
    return out;
  });
}

/** Registers the page patches. Called once, from the entry file. */
export function registerPhysicalPagePatches(): void {
  registerListPatch();
  registerPaginationPatch();
  registerCardPatch();
}
