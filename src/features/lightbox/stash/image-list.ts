/**
 * The list state behind the reader's current lightbox, captured from Stash's
 * `ImageList` and `FilteredImageList`.
 *
 * Stash's gallery Images tab is a filtered, paginated image list. The lightbox
 * receives only the current page, but the reader needs the full filtered result
 * to keep its whole-list model. Capturing the list's page shape and the
 * effective filter lets the reader ask Stash's server for that result once.
 *
 * @packageDocumentation
 */
import { currentGalleryImagesId, pathNow } from "@/core/location";
import { rememberRecent } from "@/utils/lru";
import type { MangaReaderOrder } from "../types";

/** The subset of a Stash filter model this module reads and calls. */
export interface StashListFilter {
  /** The user's search text, when there is one. */
  searchTerm?: unknown;
  /** The active filter criteria, when there are any. */
  criteria?: unknown;
  /** The page Stash is showing, one-based. */
  currentPage?: unknown;
  /** How many images Stash puts on one page. */
  itemsPerPage?: unknown;
  /** Clones the filter model, preserving its methods and random seed. */
  clone?: () => unknown;
  /** Builds the GraphQL find filter for the current list. */
  makeFindFilter?: () => unknown;
  /** Builds the GraphQL image filter for the current list. */
  makeFilter?: () => unknown;
}

/** The identity fields that tie a list, its pager and a reader sync together. */
export interface StashImageListIdentity {
  /** Pathname the list was rendered on. */
  path: string;
  /** The gallery page the list belongs to, or "" outside a gallery Images tab. */
  galleryId: string;
  /** How many images Stash puts on one page. */
  itemsPerPage: number;
  /** How many images the filtered list has in total. */
  totalCount: number;
}

/** The minimal shape of the list page Stash showed. */
export interface StashImageListSnapshot extends StashImageListIdentity {
  /** Whether the raw list filter narrows the list with a search or criterion. */
  filtered: boolean;
  /** The page Stash is showing, one-based. */
  currentPage: number;
  /** The ids of the images on the current page, in list order. */
  imageIds: string[];
  /** The raw image rows of the current page, when Stash handed them over. */
  imageItems: unknown[];
  /** The effective filter model used to build this list */
  filterModel: StashListFilter | null;
}

/** The full filtered list query derived from Stash's captured state. */
export interface StashFilteredQuery {
  /** The list snapshot the query was derived from. */
  snapshot: StashImageListSnapshot;
  /** The GraphQL filter variables for the full filtered result. */
  findFilter: Record<string, unknown>;
  /** The GraphQL image filter variables for the full filtered result. */
  imageFilter: Record<string, unknown>;
  /** The order the filtered result is read in. */
  order: MangaReaderOrder;
  /** Identity of the filtered list, for cache matching. */
  key: string;
}

/** The paging handle Stash's `ImageList` exposes through its props. */
export interface StashImageListPager {
  /** The snapshot of the list the callback belongs to */
  snapshot: StashImageListSnapshot;
  /**
   * Stash's own page change callback.
   *
   * @param page - One-based page to show
   */
  onChangePage: (page: number) => void;
}

/**
 * Whether two list identities describe the same list shape.
 *
 * @param a - One list identity
 * @param b - The other list identity
 * @returns True when path, gallery, page size and total agree
 */
export function sameImageListIdentity(
  a: StashImageListIdentity,
  b: StashImageListIdentity
): boolean {
  return (
    a.path === b.path &&
    a.galleryId === b.galleryId &&
    a.itemsPerPage === b.itemsPerPage &&
    a.totalCount === b.totalCount
  );
}

type FilterHook = (filter: unknown) => unknown;
type ImagePage = { id?: unknown }[];

const EFFECTIVE_FILTER_LIMIT = 8;
let lastList: StashImageListSnapshot | null = null;
let lastOnChangePage: ((page: number) => void) | null = null;
const effectiveFilters = new Map<string, StashListFilter>();
const wrappedHooks = new WeakMap<FilterHook, FilterHook>();

function listFilterKey(
  galleryId = currentGalleryImagesId(),
  path = pathNow()
): string {
  return galleryId || path;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function positiveNumber(value: unknown, fallback: number): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function rememberEffectiveFilter(filter: StashListFilter): void {
  const key = listFilterKey();
  if (effectiveFilters.get(key) === filter) return;

  rememberRecent(effectiveFilters, key, filter, EFFECTIVE_FILTER_LIMIT);
}

/**
 * Records what Stash's `ImageList` rendered.
 *
 * Only the page shape and image ids are kept: the full Stash image records
 * belong to the list and do not need to outlive its render.
 *
 * @param props - The props Stash handed the `ImageList` component
 */
export function publishImageListProps(props: unknown): void {
  if (!isRecord(props)) return;
  const filter = props.filter;
  if (!isRecord(filter)) return;
  if (!Array.isArray(props.images)) return;

  const images = props.images as ImagePage;
  const galleryId = currentGalleryImagesId();
  const rawFilter = filter as StashListFilter;
  const path = pathNow();
  const filterModel =
    effectiveFilters.get(listFilterKey(galleryId, path)) ?? rawFilter;
  const filtered = hasListFilter(rawFilter);
  const currentPage = positiveNumber(filter.currentPage, 1);
  const itemsPerPage = positiveNumber(filter.itemsPerPage, images.length);
  const totalCount =
    typeof props.totalCount === "number" ? props.totalCount : images.length;
  const imageIds = images.map((image) => String(image?.id ?? ""));
  const imageItems = images.map((image) => {
    const row = image as Record<string, unknown>;
    return {
      id: row.id,
      title: row.title,
      paths: row.paths,
      visual_files: row.visual_files,
      galleries: row.galleries,
    };
  });

  const onChangePage = props.onChangePage;
  if (typeof onChangePage === "function") {
    lastOnChangePage = onChangePage as (page: number) => void;
  }

  const unchanged =
    lastList !== null &&
    lastList.path === path &&
    lastList.galleryId === galleryId &&
    lastList.filtered === filtered &&
    lastList.currentPage === currentPage &&
    lastList.itemsPerPage === itemsPerPage &&
    lastList.totalCount === totalCount &&
    lastList.imageIds.length === imageIds.length &&
    lastList.imageIds.every((id, index) => id === imageIds[index]);
  if (unchanged) {
    if (lastList) {
      lastList.imageItems = imageItems;
      lastList.filterModel = filterModel;
    }
    return;
  }

  lastList = {
    path,
    galleryId,
    filtered,
    currentPage,
    itemsPerPage,
    imageIds,
    imageItems,
    filterModel,
    totalCount,
  };
}

/**
 * Wraps Stash's `filterHook` so the effective filter used by its query is kept.
 *
 * The wrapper is cached by the original function so React sees a stable hook
 * identity and Stash's query memo does not refetch on every render.
 *
 * @param hook - The `filterHook` prop Stash handed `FilteredImageList`
 * @returns A stable wrapper that records the effective filter
 */
export function wrapImageListFilterHook(hook: FilterHook): FilterHook {
  const existing = wrappedHooks.get(hook);
  if (existing) return existing;

  const wrapped: FilterHook = (filter) => {
    const result = hook(filter);
    const effective = isRecord(result) ? result : filter;
    if (isRecord(effective)) {
      rememberEffectiveFilter(effective as StashListFilter);
      if (lastList && lastList.path === pathNow()) {
        lastList.filterModel = effective as StashListFilter;
      }
    }
    return result;
  };
  wrappedHooks.set(hook, wrapped);
  return wrapped;
}

/**
 * Whether a raw Stash filter narrows the list with a search or criterion.
 *
 * The gallery scope injected by `GalleryImagesPanel` lives only in the effective
 * filter, so the raw filter's own search and criteria are the user's filter.
 *
 * @param filter - The raw filter to inspect
 * @returns True when the list is filtered
 */
export function hasListFilter(filter: StashListFilter): boolean {
  const search =
    typeof filter.searchTerm === "string" ? filter.searchTerm.trim() : "";
  const criteria = Array.isArray(filter.criteria) ? filter.criteria : [];
  return search.length > 0 || criteria.length > 0;
}

/**
 * The last list snapshot seen for a gallery, if any.
 *
 * @param galleryId - The gallery whose snapshot is wanted
 * @returns The matching snapshot, or null
 */
export function currentImageListSnapshot(
  galleryId: string
): StashImageListSnapshot | null {
  return lastList && lastList.galleryId === galleryId ? lastList : null;
}

/**
 * Builds one list query from a Stash filter model.
 *
 * @param snapshot - Captured list snapshot
 * @param model - Stash filter model to clone
 * @param page - One-based page number
 * @param pageSize - Page size, or -1 for the whole list
 * @param keyOwner - Identity prefixed to the cache key
 * @returns The frozen query variables and order, or null when unavailable
 */
function buildQuery(
  snapshot: StashImageListSnapshot,
  model: StashListFilter,
  page: number,
  pageSize: number,
  keyOwner: string
): StashFilteredQuery | null {
  const clone = model.clone?.();
  if (!isRecord(clone)) return null;

  const filter = clone as StashListFilter;
  if (
    typeof filter.makeFindFilter !== "function" ||
    typeof filter.makeFilter !== "function"
  ) {
    return null;
  }

  filter.itemsPerPage = pageSize;
  filter.currentPage = page;
  const findFilter = filter.makeFindFilter();
  const imageFilter = filter.makeFilter();
  if (!isRecord(findFilter) || !isRecord(imageFilter)) return null;

  findFilter.per_page = pageSize;
  findFilter.page = page;

  const sort =
    typeof findFilter.sort === "string" && findFilter.sort.length > 0
      ? findFilter.sort
      : "path";
  const direction: MangaReaderOrder["direction"] =
    findFilter.direction === "DESC" ? "DESC" : "ASC";

  return {
    snapshot,
    findFilter,
    imageFilter,
    order: { sort, direction },
    key: JSON.stringify([keyOwner, findFilter, imageFilter]),
  };
}

/**
 * Builds the full filtered list query for a gallery, when its list is filtered.
 *
 * @param galleryId - The gallery being read
 * @returns The frozen query variables and order, or null when not applicable
 */
export function filteredQueryFor(galleryId: string): StashFilteredQuery | null {
  const snapshot = currentImageListSnapshot(galleryId);
  if (!snapshot?.filtered) return null;

  const effective = effectiveFilters.get(listFilterKey(galleryId));
  if (!effective) return null;
  return buildQuery(snapshot, effective, 1, -1, galleryId);
}

/**
 * Drops all captured list state.
 *
 * The reader keeps its capture between lightboxes, and tests need each world to
 * start without the previous one's list.
 */
export function resetImageListCapture(): void {
  lastList = null;
  lastOnChangePage = null;
  effectiveFilters.clear();
}

/**
 * The current paging handle of Stash's `ImageList`, when it handed one over.
 *
 * The snapshot already persists while `ImageList` is temporarily replaced by
 * Stash's loading indicator for a page fetch; only the callback has to be kept
 * alongside it.
 *
 * @returns The pager handle, or null
 */
export function currentImageListPager(): StashImageListPager | null {
  if (!lastList || !lastOnChangePage) return null;
  return { snapshot: lastList, onChangePage: lastOnChangePage };
}

/**
 * Builds the variables for one page of a captured image list.
 *
 * @param snapshot - Captured list snapshot
 * @param page - One-based Stash page number
 * @returns Find and image filters and their sort order, or null when unavailable
 */
export function pagedQueryFor(
  snapshot: StashImageListSnapshot,
  page: number
): StashFilteredQuery | null {
  const model = snapshot.filterModel;
  if (!model) return null;
  return buildQuery(
    snapshot,
    model,
    page,
    snapshot.itemsPerPage,
    snapshot.galleryId
  );
}
