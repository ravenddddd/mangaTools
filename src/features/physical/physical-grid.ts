/**
 * The gallery's Images tab, drawn by its physical files.
 *
 * Stash's image list is `SELECT DISTINCT images.id`: content that appears four
 * times in one archive is one card, at one position. With "physical pages" on,
 * this module replaces the list the two views receive (the grid and the wall) with
 * the file occurrences the gallery actually holds — and patches the two pagination
 * components so the page count and the "N–M of T" line describe what is on screen.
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
 * so the files are divided into the *same* number of pages
 * (`Q = max(page size, ceil(files / pages))`) and the same page number is rendered
 * from the file list. When the file list is shorter than the image list, Stash's
 * count is capped to what the files can fill — the alternative is an empty page.
 * The only visible cost in the other direction is that a page can hold slightly
 * more cards than the page-size selector says.
 *
 * **Rendering is still Stash's.** The occurrence entries are clones of the image
 * objects Stash would have rendered, with a synthetic id (unique React key) and
 * the occurrence's own file in `visual_files`. Everything the card draws — tags,
 * performers, the date, the popovers — comes from the clone. The real image id is
 * put back for the card's link by the `ImageCard` patch.
 *
 * Down, never sideways: this reads the shared `gallery-files` module and Stash's
 * libraries, and nothing from the reader half.
 */
import { React } from "@/ui/react";
import {
  type GalleryFileEntry,
  fetchGalleryFiles,
  fetchGalleryScope,
} from "@/core/gallery-files";
import type { MangaToolsIntl } from "@/core/plugin-api";
import { useIntl } from "@/native/stash";
import {
  currentGalleryId,
  setPhysicalGridForgetter,
  useGlobalVersion,
} from "@/core/store";
import { noteFired, registerPatch } from "@/core/patches";
import { PhysicalPagesButton } from "./physical-button";
import { physicalPageMode } from "@/core/fields";

/** What the list needs from a gallery's files, once they have been read. */
export interface GalleryGrid {
  files: GalleryFileEntry[];
  /** Every file in the gallery's scope, videos included — the revalidation count */
  total: number;
}

const cache = new Map<string, GalleryGrid>();
const inFlight = new Map<string, Promise<GalleryGrid>>();
/** Bumped by an invalidation, so a load that started before it cannot re-cache. */
let cacheGeneration = 0;
/** The ImageList patch, told that its list is gone and it has to read again. */
const listeners = new Set<() => void>();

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
  listeners.forEach((fn) => {
    fn();
  });
}

setPhysicalGridForgetter(forgetPhysicalGrids);

/** Runs `fn` whenever the file lists are forgotten; returns the way to stop. */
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
 * Each entry holds one full image object per occurrence — details, urls, tags,
 * performers, galleries, three paths — so a session over a long series otherwise
 * keeps every one of them for the life of the page. Oldest insertion goes first;
 * a gallery read again after eviction costs one query and nothing else.
 */
const GRID_CACHE_LIMIT = 8;

/**
 * Records a grid, evicting the oldest insertions past the cap.
 *
 * Exported for the unit tests: the cap is otherwise invisible from
 * outside the module, and a cache with no cap is a leak no assertion would catch.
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
 */
export function primePhysicalGrid(galleryId: string, grid: GalleryGrid): void {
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
function load(galleryId: string): Promise<GalleryGrid> {
  const cached = cache.get(galleryId);
  if (cached) return Promise.resolve(cached);

  const waiting = inFlight.get(galleryId);
  if (waiting) return waiting;

  const generation = cacheGeneration;
  let promise: Promise<GalleryGrid>;
  promise = fetchGalleryScope(galleryId)
    .then((scope) =>
      scope
        ? fetchGalleryFiles(galleryId, scope, true)
        : { files: [], total: 0 }
    )
    .then((list) => {
      const grid: GalleryGrid = { files: list.files, total: list.total };
      if (generation === cacheGeneration) {
        rememberPhysicalGrid(cache, galleryId, grid);
      }
      // Only this load's own entry: an invalidation may already have cleared it
      // and a newer load put its own promise there.
      if (inFlight.get(galleryId) === promise) inFlight.delete(galleryId);
      return grid;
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

/**
 * Stash's page count, with the files laid into it at the chosen page size.
 *
 * `imagePages` is **Stash's own count**, taken from the `pageCount` prop — not
 * derived from a total. **0.31.1 does not pass a `totalCount` to `ImageList` at
 * all** (0.32 does), and deriving the count from `undefined` made it 1, which put
 * every file on one page: the page-size selector did nothing. `pageCount` is the
 * one prop both versions give, so it is what this plans with.
 *
 * The page size is the reader's, exactly: pages 1 … P−1 hold `userPerPage` files
 * and the **last page takes the remainder**. Stash's count is the ceiling — a
 * higher number would be clamped away by `useEnsureValidPage` — but it is not
 * always reachable: when the file list is shorter than the image list (a file
 * outside the gallery's folder, an image added by hand), Stash offers pages the
 * files cannot fill, and the old arithmetic drew one of them **empty**. The
 * files therefore set a floor under the count; a gallery with more files than
 * images still gets Stash's count, and its last page the long remainder.
 *
 * Exported for the unit tests: the arithmetic is where a page that cannot be
 * reached would come from, and it is the cheapest part of this module to pin.
 */
export function physicalPagePlan(
  imagePages: number,
  userPerPage: number,
  fileCount: number
): { pages: number; perPage: number } {
  const perPage = Math.max(1, userPerPage);
  const stashed = Math.max(1, Math.floor(imagePages) || 1);
  const fillable = Math.max(1, Math.ceil(Math.max(0, fileCount) / perPage));
  return { pages: Math.min(stashed, fillable), perPage };
}

/**
 * The first and last numbers of one physical page's "N–M of T" line.
 *
 * Stash's own arithmetic (`PaginationIndex` in `List/Pagination.tsx`) with the
 * file total in place of the deduplicated one. Kept beside the plan because the
 * two have to agree: a page the plan clamps to must not report another page's
 * range, and the last page takes the whole remainder, so its M is the file total.
 */
export function physicalIndexRange(
  page: number,
  perPage: number,
  total: number,
  pages: number
): { first: number; last: number } {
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
 * formatting. Falls back to the bare digits where an older React Intl has none —
 * the same text with no thousands separator.
 */
export function physicalIndexText(
  intl: MangaToolsIntl,
  page: number,
  perPage: number,
  total: number,
  pages: number
): string {
  const range = physicalIndexRange(page, perPage, total, pages);
  const number = (value: number) =>
    typeof intl.formatNumber === "function"
      ? intl.formatNumber(value)
      : String(value);
  return (
    number(range.first) +
    "-" +
    number(range.last) +
    " of " +
    number(Math.max(0, Math.floor(total) || 0))
  );
}

/**
 * The line above an image list. Stash draws it in `ImageList`'s own render, one
 * level above the component this module patches, from the query's deduplicated
 * total — which is why it cannot be fixed through props.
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
  filter?: {
    sortBy?: string;
    sortDirection?: string;
    currentPage?: number;
    itemsPerPage?: number;
    displayMode?: string;
    /** The search box, and any criterion the reader added. */
    searchTerm?: string;
    criteria?: unknown[];
  };
  images?: Occurrence[];
  totalCount?: number;
  pageCount?: number;
  selectedIds?: Set<string>;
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

/** A file occurrence as a card — the image's own object, with the file swapped in. */
function occurrenceOf(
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
    // Unique across occurrences of the same image, which is what React keys and
    // the grid's selection bookkeeping need. The ImageCard patch turns it back
    // into the real image id for the card's link.
    id: occurrenceId(file.imageId, file.fileId),
    title: liveImage ? (image.title ?? "") : (image.title ?? file.title),
    paths: {
      thumbnail: paths.thumbnail || file.thumbnail,
      preview: paths.preview || file.preview,
      image: withFragment(paths.image || file.imageUrl, file.fileId),
    },
    visual_files: [
      {
        __typename: "ImageFile",
        id: file.fileId,
        path: file.path,
        width: file.width,
        height: file.height,
      },
    ],
    tags: image.tags || [],
    performers: image.performers || [],
    galleries: image.galleries || [],
    studio: image.studio || null,
    organized: !!image.organized,
    o_counter: image.o_counter || 0,
  };
}

/** One physical page, as the list needs it. */
export interface PhysicalPage {
  images: Occurrence[];
  selectedIds: Set<string>;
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
 */
export function expandPhysicalPage(
  props: ImageListProps,
  grid: GalleryGrid
): PhysicalPage | null {
  const filter = props.filter;
  if (filter?.sortBy !== "path") return null;
  if (String(filter?.sortDirection || "").toUpperCase() !== "ASC") return null;

  // **A filtered list keeps Stash's own results.** The expansion starts from the
  // gallery's whole file list and would ignore the search box and every criterion
  // — showing a page of images the query did not return. What a *filtered*
  // occurrence list would mean (only the occurrences of the matched images?) is a
  // question of its own; until it is answered, the deduplicated results are the
  // honest ones.
  if (filter?.searchTerm) return null;
  if ((filter?.criteria?.length ?? 0) > 0) return null;

  if (!grid || grid.files.length === 0) return null;

  const userPerPage = Math.max(1, Number(filter?.itemsPerPage) || 100);

  // Stash's page count as it passed it to the list. `totalCount` is only a
  // fallback: this Stash gives `ImageList` a `pageCount` and no total.
  const stashedPages = Number(props.pageCount) || 0;
  const imagePages =
    stashedPages > 0
      ? stashedPages
      : Math.max(1, Math.ceil((Number(props.totalCount) || 0) / userPerPage));

  const plan = physicalPagePlan(imagePages, userPerPage, grid.total);
  const wanted = Number(filter?.currentPage) || 1;
  const page = Math.min(Math.max(1, wanted), plan.pages);

  const range = physicalIndexRange(page, plan.perPage, grid.total, plan.pages);
  const files = grid.files.slice(range.first - 1, range.last);
  const live = new Map<string, Record<string, unknown>>();
  for (const image of props.images || []) {
    const id = realImageId(image.id);
    if (id) live.set(id, image as Record<string, unknown>);
  }
  const images = files.map((file) =>
    occurrenceOf(file, live.get(file.imageId))
  );

  // Selection is by image: every occurrence of a selected image is selected, and
  // a click on any of them selects the image Stash knows.
  const selected = new Set<string>();
  const selectedIds = props.selectedIds;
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
    selectedIds: selected,
    onSelectChange: change,
    total: grid.total,
    perPage: plan.perPage,
    pages: plan.pages,
    page,
  };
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

    // The route's gallery whether or not the expansion is in force: a mode turned
    // off while the tab is open still has to hand the count line back.
    const routeGalleryId = currentGalleryId();
    const mode = physicalPageMode();
    const galleryId = mode ? routeGalleryId : "";
    const [, bump] = React.useState(0);
    // A value to re-run the load effect, not one the render reads: an
    // invalidation (an image deletion) has to fetch the file list again, and the
    // completion bump above must not re-run it — that would be a fetch loop.
    const [invalidated, setInvalidated] = React.useState(0);

    React.useEffect(
      () => watchPhysicalGrids(() => setInvalidated((n) => n + 1)),
      []
    );

    React.useEffect(() => {
      if (!galleryId) return;
      let live = true;
      load(galleryId).then(() => {
        if (live) bump((n: number) => n + 1);
      });
      return () => {
        live = false;
      };
    }, [galleryId, invalidated]);

    const grid = galleryId ? cache.get(galleryId) : undefined;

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
    // cleared one stays ignored. `pageCount` is the one count 0.31.1 and 0.32 both
    // pass, so `totalCount` (0.32 only) cannot stand in for it.
    const searchTerm = filter?.searchTerm;
    const criteriaCount = filter?.criteria?.length ?? 0;
    const pageCount = props.pageCount;
    const totalCount = props.totalCount;
    const selectedIds = props.selectedIds;

    // **The selection handler is read through a ref, not a dependency.** It is a
    // plain function in `useListSelect`, so its identity changes whenever the list
    // around this one re-renders — and a changed dependency would rebuild `images`,
    // which is the identity the lightbox watches. The wrapper is stable; the
    // handler it calls is always the current one.
    const selectRef = React.useRef<ImageListProps["onSelectChange"]>(undefined);
    selectRef.current = props.onSelectChange;

    const change = React.useCallback(
      (synthetic: string, chosen: boolean, shiftKey: boolean) => {
        selectRef.current?.(realImageId(synthetic), chosen, shiftKey);
      },
      []
    );

    const expanded = React.useMemo(
      () =>
        mode && grid
          ? expandPhysicalPage({ ...props, onSelectChange: change }, grid)
          : null,
      [
        mode,
        grid,
        props.images,
        sortBy,
        sortDirection,
        currentPage,
        itemsPerPage,
        searchTerm,
        criteriaCount,
        pageCount,
        totalCount,
        selectedIds,
        change,
      ]
    );

    /**
     * **The "N–M of T" line, which no prop reaches.** Stash draws it in
     * `ImageList`'s own render above this component, from the query's
     * deduplicated total; the list is handed `totalCount`/`pageCount` but the
     * line is computed before it. So it is one text node in the DOM, and this is
     * the module that knows the file total.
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
    // reader finds out the mode is not on. It decides for itself whether this list
    // is the one it belongs to (a gallery's Images tab, with the setting on), and
    // portals itself into the toolbar.
    return React.createElement(
      React.Fragment,
      null,
      rendered,
      React.createElement(PhysicalPagesButton, {
        filter: props.filter,
        files: grid?.files,
      })
    );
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

/** Registers the two patches. Called once, from the entry file. */
export function registerPhysicalPagePatches(): void {
  registerListPatch();
  registerCardPatch();
}
