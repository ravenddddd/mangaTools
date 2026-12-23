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
import { currentGalleryImagesId } from "@/core/location";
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

/** The minimal shape of the list page Stash showed. */
export interface StashImageListSnapshot {
  /** The gallery page the list belongs to, or "" outside a gallery Images tab. */
  galleryId: string;
  /** Whether the raw list filter narrows the list with a search or criterion. */
  filtered: boolean;
  /** The page Stash is showing, one-based. */
  currentPage: number;
  /** How many images Stash puts on one page. */
  itemsPerPage: number;
  /** The ids of the images on the current page, in list order. */
  imageIds: string[];
  /** How many images the filtered list has in total. */
  totalCount: number;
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

type FilterHook = (filter: unknown) => unknown;
type ImagePage = { id?: unknown }[];

let lastList: StashImageListSnapshot | null = null;
const effectiveFilters = new Map<string, StashListFilter>();
const wrappedHooks = new WeakMap<FilterHook, FilterHook>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function positiveNumber(value: unknown, fallback: number): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function rememberEffectiveFilter(filter: StashListFilter): void {
  const galleryId = currentGalleryImagesId();
  if (!galleryId) return;
  if (effectiveFilters.get(galleryId) === filter) return;

  effectiveFilters.delete(galleryId);
  effectiveFilters.set(galleryId, filter);
  while (effectiveFilters.size > 8) {
    const oldest = effectiveFilters.keys().next().value;
    if (oldest === undefined) break;
    effectiveFilters.delete(oldest);
  }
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
  const filtered = hasListFilter(filter as StashListFilter);
  const currentPage = positiveNumber(filter.currentPage, 1);
  const itemsPerPage = positiveNumber(filter.itemsPerPage, images.length);
  const totalCount =
    typeof props.totalCount === "number" ? props.totalCount : images.length;
  const imageIds = images.map((image) => String(image?.id ?? ""));

  const unchanged =
    lastList !== null &&
    lastList.galleryId === galleryId &&
    lastList.filtered === filtered &&
    lastList.currentPage === currentPage &&
    lastList.itemsPerPage === itemsPerPage &&
    lastList.totalCount === totalCount &&
    lastList.imageIds.length === imageIds.length &&
    lastList.imageIds.every((id, index) => id === imageIds[index]);
  if (unchanged) return;

  lastList = {
    galleryId,
    filtered,
    currentPage,
    itemsPerPage,
    imageIds,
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
 * Builds the full filtered list query for a gallery, when its list is filtered.
 *
 * @param galleryId - The gallery being read
 * @returns The frozen query variables and order, or null when not applicable
 */
export function filteredQueryFor(galleryId: string): StashFilteredQuery | null {
  const snapshot = currentImageListSnapshot(galleryId);
  if (!snapshot?.filtered) return null;

  const effective = effectiveFilters.get(galleryId);
  if (!effective) return null;

  const clone = effective.clone?.();
  if (!isRecord(clone)) return null;

  const model = clone as StashListFilter;
  if (
    typeof model.makeFindFilter !== "function" ||
    typeof model.makeFilter !== "function"
  ) {
    return null;
  }

  model.itemsPerPage = -1;
  model.currentPage = 1;
  const findFilter = model.makeFindFilter();
  const imageFilter = model.makeFilter();
  if (!isRecord(findFilter) || !isRecord(imageFilter)) return null;

  findFilter.per_page = -1;
  findFilter.page = 1;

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
    key: JSON.stringify([galleryId, findFilter, imageFilter]),
  };
}

/**
 * Drops all captured list state.
 *
 * The reader keeps its capture between lightboxes, and tests need each world to
 * start without the previous one's list.
 */
export function resetImageListCapture(): void {
  lastList = null;
  effectiveFilters.clear();
}
