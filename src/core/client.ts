/**
 * The Apollo client, and the pure predicates that decide what a mutation
 * invalidates. Split from the store so the settings sync can reach the client
 * without importing the gallery store.
 */
import { requirePluginApi } from "./plugin-api";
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
 */
export function stashClient(): MangaToolsApolloClient | null {
  try {
    return pluginApi().utils.StashService.getClient();
  } catch (e) {
    console.error("[mangaTools] failed to get the Apollo client:", e);
    return null;
  }
}

/** A GraphQL document's operation name, or "" when it cannot be read. */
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
 */
export function refreshesStoreAfter(name: string | null): boolean {
  return name === "GalleryUpdate" || name === "GalleriesUpdate";
}

/**
 * Whether a mutation's operation name changes what images a gallery holds.
 *
 * A deletion is the one Stash mutation that can make the Images tab's file list
 * wrong: the list refetches from Apollo without the deleted images, but the
 * physical grid was expanded from files this plugin cached, and nothing in that
 * refetch touches the cache. Exported for the unit tests, like the predicate
 * above — the wrapper's branches cannot be told apart by counting queries.
 */
export function forgetsGridAfter(name: string | null): boolean {
  return name === "ImageDestroy" || name === "ImagesDestroy";
}
