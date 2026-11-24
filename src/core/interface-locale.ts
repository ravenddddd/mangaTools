/**
 * The language Stash's interface is set to.
 *
 * The tools half's React surfaces read it from Stash's `IntlProvider`; the DOM
 * surfaces - the studio tab and the React root it mounts, which is outside that
 * provider - cannot, and `navigator.language` is the *browser's* language, not
 * the one this Stash is set to (a Chinese interface on an English browser read
 * English). This module asks Stash once, keeps the answer, and tells whoever is
 * listening when it arrives.
 */
import { gqlDoc, requirePluginApi } from "./plugin-api";

let value: string | null = null;
let pending: Promise<string> | null = null;
const listeners = new Set<(locale: string) => void>();

/** The best answer so far: Stash's language if loaded, else the browser's. */
export function localeNow(): string {
  if (value) return value;
  return typeof navigator === "undefined" ? "en-GB" : navigator.language;
}

/** Calls the listener when the interface language arrives; returns an undo. */
export function subscribeLocale(
  listener: (locale: string) => void
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Reads the interface language once; safe to call from several places. */
export function loadInterfaceLocale(): Promise<string> {
  if (value) return Promise.resolve(value);
  if (pending) return pending;

  pending = (async () => {
    try {
      const query = gqlDoc(
        "query MangaToolsLocale { configuration { interface { language } } }",
        "read the interface language"
      );
      const client = requirePluginApi().utils.StashService.getClient();
      if (query && client) {
        const data = await client
          .query({ query, fetchPolicy: "no-cache" })
          .then((res) => res?.data);
        const configuration = data?.configuration as
          | { interface?: { language?: unknown } }
          | undefined;
        const language = configuration?.interface?.language;
        if (typeof language === "string" && language) {
          value = language;
        }
      }
    } catch {
      // A Stash that cannot answer leaves the browser's language in place.
    }
    const resolved = localeNow();
    for (const listener of listeners) listener(resolved);
    pending = null;
    return resolved;
  })();

  return pending;
}
