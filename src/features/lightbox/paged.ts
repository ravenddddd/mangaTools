/**
 * Lazy page chunks shared by paged galleries and standalone image lists.
 *
 * Gallery paged loading keeps a complete lightweight index and fills page details
 * per chunk. Standalone image lists keep only the loaded window of chunks.
 *
 * @packageDocumentation
 */
import type { MangaReaderGallery } from "./types";
import type { MangaReaderPage } from "./layout/spreads";
import type { LightboxImage } from "./stash/stash-lightbox";

const IMAGE_SOURCE_PREFIX = "images:";

/**
 * Builds the synthetic gallery id for a standalone image list opening.
 *
 * @param serial - Monotonic opening number
 * @returns The id
 */
export function imageSourceId(serial: number): string {
  return IMAGE_SOURCE_PREFIX + serial;
}

/**
 * Whether an id names a standalone image list opening.
 *
 * @param id - Gallery or source id
 * @returns True for a standalone image source
 */
export function isImageSourceId(id: string): boolean {
  return id.startsWith(IMAGE_SOURCE_PREFIX);
}

/**
 * The global index of the first loaded page.
 *
 * @param gallery - The reader gallery
 * @returns The starting global page index
 */
export function pageBase(gallery: MangaReaderGallery): number {
  return gallery.base ?? 0;
}

/**
 * The total number of pages in the source list.
 *
 * @param gallery - The reader gallery
 * @returns Total page count
 */
export function pageTotal(gallery: MangaReaderGallery): number {
  return gallery.paging?.total ?? gallery.pages.length;
}

/**
 * The page at a global page index, when loaded.
 *
 * @param gallery - The reader gallery
 * @param index - Global page index
 * @returns The page, or undefined when outside the window
 */
export function pageAt(
  gallery: MangaReaderGallery,
  index: number
): MangaReaderPage | undefined {
  return gallery.pages[index - pageBase(gallery)];
}

/**
 * The lightbox image at a global page index, when loaded.
 *
 * @param gallery - The reader gallery
 * @param index - Global page index
 * @returns The image, or undefined when outside the window
 */
export function imageAt(
  gallery: MangaReaderGallery,
  index: number
): LightboxImage | undefined {
  return gallery.images[index - pageBase(gallery)];
}

/**
 * Whether the gallery holds only a loaded window rather than a complete index.
 *
 * @param gallery - The reader gallery
 * @returns True for a windowed paged source
 */
export function isWindowed(gallery: MangaReaderGallery): boolean {
  return !!gallery.paging && !gallery.paging.complete;
}

/**
 * Whether the page's chunk is in hand, so moving to it needs no fetch.
 *
 * @param gallery - The reader gallery
 * @param index - Global page index
 * @returns True when the page can be drawn without loading a chunk
 */
export function pageReady(gallery: MangaReaderGallery, index: number): boolean {
  const paging = gallery.paging;
  if (!paging) return true;
  if (!paging.complete && (index < 0 || index >= paging.total)) return true;
  return paging.loaded.has(Math.floor(index / paging.chunkSize));
}

/**
 * Fetches one chunk unless it is already loaded or loading, and applies it.
 *
 * @param gallery - The reader gallery to update
 * @param chunk - Zero-based chunk number
 * @returns Whether the gallery changed
 */
export function loadChunk(
  gallery: MangaReaderGallery,
  chunk: number
): Promise<boolean> {
  const paging = gallery.paging;
  if (!paging || chunk < 0 || chunk * paging.chunkSize >= paging.total) {
    return Promise.resolve(false);
  }
  if (paging.loaded.has(chunk)) return Promise.resolve(false);
  const existing = paging.loading.get(chunk);
  if (existing) return existing;

  const request = paging
    .fetchChunk(chunk)
    .then((result) => {
      paging.loading.delete(chunk);
      if (paging.loaded.has(chunk)) return false;

      const start = chunk * paging.chunkSize;
      const remaining = Math.max(0, paging.total - start);
      const expected = Math.min(paging.chunkSize, remaining);
      const pages = result.pages.slice(0, expected);
      const images = result.images.slice(0, expected);
      if (pages.length < expected) return false;

      if (paging.complete) {
        for (let i = 0; i < expected; i++) {
          const current = gallery.pages[start + i];
          if (!current || String(current.id) !== String(pages[i].id)) {
            return false;
          }
        }
        let layoutChanged = false;
        let urlChanged = false;
        for (let i = 0; i < expected; i++) {
          const at = start + i;
          const current = gallery.pages[at];
          if (
            current.width !== pages[i].width ||
            current.height !== pages[i].height
          ) {
            layoutChanged = true;
          }
          if (current.url !== pages[i].url) urlChanged = true;
          Object.assign(current, pages[i]);
          gallery.images[at] = images[i] ?? gallery.images[at];
        }
        paging.loaded.add(chunk);
        if (layoutChanged) gallery.rescreens = true;
        if (layoutChanged || urlChanged) gallery.pages = gallery.pages.slice();
        return true;
      }

      const target = paging.target;
      const wanted = target === undefined || target === chunk;
      const windowStart = pageBase(gallery);
      const windowEnd = windowStart + gallery.pages.length;
      const startChunk = Math.floor(windowStart / paging.chunkSize);
      const endChunk =
        gallery.pages.length > 0
          ? Math.floor((windowEnd - 1) / paging.chunkSize)
          : startChunk - 1;
      const containsTarget =
        target === undefined || (target >= startChunk && target <= endChunk);
      const adjacent =
        (start === windowEnd && windowEnd > windowStart) ||
        (start + pages.length === windowStart && windowStart > 0);

      if (adjacent && (wanted || containsTarget)) {
        if (start === windowEnd && windowEnd > windowStart) {
          gallery.pages = gallery.pages.concat(pages);
          gallery.images = gallery.images.concat(images);
        } else {
          gallery.pages = pages.concat(gallery.pages);
          gallery.images = images.concat(gallery.images);
          gallery.base = start;
        }
      } else if (!adjacent && wanted) {
        gallery.pages = pages;
        gallery.images = images;
        gallery.base = start;
        paging.loaded.clear();
      } else {
        // A late answer to a request the reader has moved past: the loaded window
        // stays where the reader is, and this chunk is fetched again if needed.
        return false;
      }
      paging.loaded.add(chunk);
      gallery.rescreens = true;
      return true;
    })
    .catch((error: unknown) => {
      paging.loading.delete(chunk);
      throw error;
    });

  paging.loading.set(chunk, request);
  return request;
}

/**
 * Ensures the chunk containing a page is loaded and prefetches the chunk next to it.
 *
 * @param gallery - The reader gallery
 * @param index - Global page index
 * @param onChange - Called after an asynchronous chunk changes the gallery
 * @param onFailure - Called when the current page's chunk request fails
 * @returns Whether the page's chunk is loaded now
 */
export function ensurePageLoaded(
  gallery: MangaReaderGallery,
  index: number,
  onChange: () => void,
  onFailure?: (error: unknown) => void
): boolean {
  const paging = gallery.paging;
  if (!paging) return true;
  if (index < 0 || index >= pageTotal(gallery)) return true;

  const request = (
    target: number,
    failure: string,
    onError?: (error: unknown) => void
  ): void => {
    const inFlight = paging.loading.get(target);
    if (inFlight) {
      if (onError) void inFlight.catch((error: unknown) => onError(error));
      return;
    }
    void loadChunk(gallery, target)
      .then((changed) => {
        if (changed) onChange();
      })
      .catch((error: unknown) => {
        if (onError) onError(error);
        else console.error(failure, error);
      });
  };

  const chunk = Math.floor(index / paging.chunkSize);
  if (!paging.complete) paging.target = chunk;
  if (!paging.loaded.has(chunk)) {
    request(chunk, "[mangaReader] could not load a page chunk:", onFailure);
    return false;
  }

  const prefetch = (target: number): void => {
    if (paging.loaded.has(target)) return;
    request(target, "[mangaReader] could not prefetch a page chunk:");
  };
  const offset = index - chunk * paging.chunkSize;
  if (offset >= paging.chunkSize - 1) prefetch(chunk + 1);
  if (offset <= 0) prefetch(chunk - 1);
  return true;
}
