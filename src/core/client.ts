/**
 * The Apollo client, and the pure predicates that decide what a mutation
 * invalidates. Split from the store so the settings sync can reach the client
 * without importing the gallery store.
 *
 * @packageDocumentation
 */
import { gqlDoc, requirePluginApi } from "./plugin-api";
import type { MangaToolsApolloClient } from "./plugin-api";

function pluginApi() {
  return requirePluginApi();
}

/**
 * The Apollo client this plugin reads and writes through, or null.
 *
 * Stash injects StashService itself, and `getClient` throws until the client
 * exists, so the failure is a real one and every caller wants the same thing
 * from it: a log they can grep, and no request. Consolidating it here keeps that
 * log one line rather than four copies that have to stay identical.
 *
 * @returns The client, or null when it cannot be obtained
 */
export function stashClient(): MangaToolsApolloClient | null {
  try {
    return pluginApi().utils.StashService.getClient();
  } catch (e) {
    console.error("[mangaTools] failed to get the Apollo client:", e);
    return null;
  }
}

/**
 * Builds one GraphQL document the first time it is asked for.
 *
 * @param text - GraphQL source
 * @returns A getter that caches the document, or null when it cannot be built
 */
export function lazyGqlDoc(text: string): () => unknown {
  let document: unknown = null;
  return () => {
    if (!document) document = gqlDoc(text);
    return document;
  };
}

/**
 * A GraphQL document's operation name, or "" when it cannot be read.
 *
 * @param document - GraphQL document to inspect
 * @returns The operation name, or "" when none can be read
 */
export function operationName(document: unknown): string {
  const definitions = (
    document as
      | { definitions?: Array<{ name?: { value?: string } }> }
      | null
      | undefined
  )?.definitions;
  return definitions?.[0]?.name?.value || "";
}

/**
 * Whether a mutation's operation name is one whose success changes the store.
 *
 * Extracted so the decision can be pinned without a client: the wrapper's other
 * two branches — a rejection, and every other document including the plugin's
 * own settings write — are the ones that must *not* refresh, and a test that can
 * only count live queries is too noisy to tell them apart.
 *
 * @param name - Operation name of the mutation
 * @param variables - Mutation variables, checked for a custom-fields or URLs change
 * @returns True when the mutation should refresh the store
 */
export function refreshesStoreAfter(
  name: string | null,
  variables?: Record<string, unknown>
): boolean {
  if (name === "GalleriesUpdate") return true;
  if (name !== "GalleryUpdate") return false;
  const input = variables?.input;
  if (!input || typeof input !== "object") return false;
  const fields = input as { custom_fields?: unknown; urls?: unknown };
  return fields.custom_fields !== undefined || fields.urls !== undefined;
}

const GRID_INVALIDATING = new Set([
  "ImageDestroy",
  "ImagesDestroy",
  "ImageUpdate",
  "ImagesUpdate",
  "BulkImageUpdate",
  "AddGalleryImages",
  "RemoveGalleryImages",
  "DeleteFiles",
]);

/**
 * Whether a mutation's operation name changes what the physical grid should show.
 *
 * Apollo refetches the list after these, but the physical grid expands a cached
 * file list that nothing in that refetch invalidates (see forgetPhysicalGrids):
 * image/file deletion, image metadata edits and gallery membership changes all
 * affect what the cache holds.
 *
 * @param name - Operation name of the mutation
 * @returns True when the cached physical grid must be forgotten
 */
export function forgetsGridAfter(name: string | null): boolean {
  return name !== null && GRID_INVALIDATING.has(name);
}

const GALLERY_MEMBERSHIP_MUTATIONS = new Set([
  "ImageDestroy",
  "ImagesDestroy",
  "AddGalleryImages",
  "RemoveGalleryImages",
  "DeleteFiles",
]);

/**
 * Whether a mutation can change the images in a gallery, not just their metadata.
 *
 * @param name - Operation name of the mutation
 * @param input - Mutation input, checked for a gallery list on image updates
 * @returns True when the mutation can change a gallery's images
 */
export function changesGalleryImages(
  name: string | null,
  input?: unknown
): boolean {
  if (name === null) return false;
  if (GALLERY_MEMBERSHIP_MUTATIONS.has(name)) return true;
  if (name !== "ImageUpdate" && name !== "BulkImageUpdate") return false;
  if (!input || typeof input !== "object") return false;
  const galleries = (input as { gallery_ids?: unknown }).gallery_ids;
  return galleries !== undefined && galleries !== null;
}
