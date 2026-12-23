/**
 * The bridge between the gallery store and the reader half.
 *
 * @packageDocumentation
 */
/**
 * The small slice of the tools half's store the reading half needs.
 *
 * The reader asks two questions — whether a gallery is marked manga, and when
 * the store or the plugin settings changed — without importing the store itself.
 * The store registers its answers here when it loads; the reader can therefore be
 * loaded and tested on its own, and a bundle where the tools half failed still
 * has a defined (empty) answer rather than a module error.
 *
 * @param galleryId - Gallery id to look up, or absent
 * @returns True when marked manga, false when not, or null while unknown
 */
export type MarkedLookup = (
  galleryId: string | null | undefined
) => boolean | null;

let lookup: MarkedLookup = () => null;
const watchers = new Set<() => void>();

/**
 * Registered by the tools half's store when it loads
 *
 * @param next - Lookup to register
 */
export function setMarkedLookup(next: MarkedLookup): void {
  lookup = next;
}

/**
 * A gallery's mark, from the tools half's store; unknown while it has not loaded
 *
 * @param galleryId - Gallery id to look up, or absent
 * @returns True when marked manga, false when not, or null while unknown
 */
export function markedInStore(
  galleryId: string | null | undefined
): boolean | null {
  return lookup(galleryId);
}

/**
 * Runs `fn` whenever the store refreshes, and returns the way to stop
 *
 * @param fn - Called whenever the store refreshes
 * @returns A function that removes the listener
 */
export function watchStore(fn: () => void): () => void {
  watchers.add(fn);
  return () => {
    watchers.delete(fn);
  };
}

/** Called by the store after it refreshes or its settings are re-read */
export function notifyStoreWatchers(): void {
  watchers.forEach((fn) => {
    fn();
  });
}
