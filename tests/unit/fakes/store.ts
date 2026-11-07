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
import { answers, queries } from "./plugin-api";
import { refreshAfterWrite, store } from "../../../src/core/store";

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

/** Clears the client's answers and the log of what was asked */
export function resetClient(): void {
  answers.galleries = [];
  answers.pluginConfig = {};
  answers.failQueries = false;
  queries.length = 0;
}
