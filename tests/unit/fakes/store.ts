/**
 * The store, filled the way the plugin fills it.
 *
 * A surface that reads the gallery map — the badge, the mark, the details
 * panel — is only meaningful once the client has answered: the store is that
 * answer, and an empty one means "the question has not been asked". So a test
 * hands the fake client its galleries and lets the plugin's own refresh put
 * them in place.
 *
 * Waiting is a poll rather than a fixed number of turns: the store replaces
 * itself wholesale, so "the answer landed" is a question about what is in it,
 * and a test that merely slept would sometimes read the previous answer.
 */
import {
  answers,
  eventListeners,
  historyReplaces,
  lightboxShows,
  mutations,
  queries,
  toasts,
} from "./plugin-api";
import { refreshAfterWrite, store } from "../../../src/core/store";
import { resetPendingFields } from "../../../src/core/fields/pending-fields";
import { resetPluginSettingsCache } from "../../../src/core/settings/transport";

export interface StoreGallery {
  id: string;
  custom_fields?: { [key: string]: string };
  urls?: string[];
}

/** Whether the store now holds exactly the galleries it was given */
function matches(galleries: StoreGallery[]): boolean {
  const held = store;
  if (!held) return galleries.length === 0;
  if (held.size !== galleries.length) return false;
  return galleries.every((gallery) => {
    const fields = held.get(String(gallery.id));
    return JSON.stringify(fields) === JSON.stringify(gallery.custom_fields);
  });
}

/** Fills the store with what the client will answer, and waits for it to land */
export async function storeOf(galleries: StoreGallery[]): Promise<void> {
  answers.galleries = galleries.map((gallery) => ({ ...gallery }));
  refreshAfterWrite();
  for (let attempt = 0; attempt < 100; attempt++) {
    if (matches(galleries)) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error("the store never took the answer the client gave it");
}

/**
 * Clears every answer the fake can give, and every log of what was asked.
 *
 * A test file runs its cases in one process: an answer left set by one case is an
 * answer the next one reads without meaning to. Patch registrations and the
 * module-level caches of the plugin itself are deliberately not touched — they are
 * what the file is about.
 */
export function resetClient(): void {
  resetPluginSettingsCache();
  resetPendingFields();
  answers.holdReaderGallery = null;
  answers.galleries = [];
  answers.pluginConfig = {};
  answers.readerGallery = null;
  answers.readerFilteredGallery = null;
  answers.readerImageCount = null;
  answers.galleryDefaultPageSize = 40;
  answers.imageListPages = null;
  answers.physicalGallery = null;
  answers.failQueries = false;
  answers.failMutations = false;
  answers.failPageQueries = false;
  answers.pageQuery = null;
  answers.imageGalleries = {};
  answers.imageCards = {};
  answers.strict = true;
  answers.pythonPath = "";
  answers.stashVersion = "v0.32.0";
  answers.pluginOperation = null;
  queries.length = 0;
  mutations.length = 0;
  toasts.length = 0;
  lightboxShows.length = 0;
  historyReplaces.length = 0;
  for (const name of Object.keys(eventListeners)) delete eventListeners[name];
}
