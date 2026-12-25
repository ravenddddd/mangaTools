/**
 * Stash's configured page size for gallery Images lists.
 *
 * @packageDocumentation
 */
import { lazyGqlDoc, stashClient } from "@/core/client";

/** Stash's default page size when the configuration does not provide one. */
export const DEFAULT_PAGE_SIZE = 40;

const DEFAULT_FILTERS_QUERY_TEXT = [
  "query MangaReaderDefaultFilters {",
  "  configuration {",
  "    ui",
  "  }",
  "}",
].join("\n");

let query: unknown = null;

/**
 * Reads the gallery Images list's configured page size.
 *
 * Falls back to Stash's default of 40 when the setting is missing or unreadable.
 *
 * @returns The page size
 */
export async function fetchGalleryDefaultPageSize(): Promise<number> {
  if (!query) query = lazyGqlDoc(DEFAULT_FILTERS_QUERY_TEXT)();
  const client = stashClient();
  if (!query || !client) return DEFAULT_PAGE_SIZE;

  try {
    const data = (await client
      .query({
        query,
        fetchPolicy: "no-cache",
      })
      .then((res) => res?.data)) as
      | {
          configuration?: {
            ui?: {
              defaultFilters?: {
                gallery_images?: {
                  find_filter?: { per_page?: unknown };
                };
              };
            };
          };
        }
      | undefined;
    const value =
      data?.configuration?.ui?.defaultFilters?.gallery_images?.find_filter
        ?.per_page;
    const pageSize = Number(value);
    return Number.isFinite(pageSize) && pageSize > 0
      ? pageSize
      : DEFAULT_PAGE_SIZE;
  } catch (error) {
    console.error(
      "[mangaReader] could not read the default gallery page size:",
      error
    );
    return DEFAULT_PAGE_SIZE;
  }
}
