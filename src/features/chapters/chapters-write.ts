/**
 * Writing a gallery's chapters and announcing the change. Serialises the format
 * from chapters.ts and hands it to core/mark's write.
 *
 * @packageDocumentation
 */
import { type MangaReaderChapter, serializeChapters } from "./chapters";
import type { MangaReaderPage } from "@/features/lightbox/layout/spreads";
import { writeChapters as writeFieldChapters } from "@/core/fields/mark";

/** Who wants to hear that a gallery's chapters have changed, and what to */
const listeners: ((
  galleryId: string,
  chapters: MangaReaderChapter[]
) => void)[] = [];

/**
 * Writes a gallery's chapters and announces them.
 *
 * Nothing is announced for a write that failed. Callers decide how to report
 * the failure; the Chapters tab shows a toast and logs the error.
 *
 * @param galleryId - The gallery whose chapters are written
 * @param next - The chapters to store
 * @param pages - The gallery's pages, used to serialize page ranges
 * @returns Resolves when the chapters are stored and announced
 */
export function writeChapters(
  galleryId: string,
  next: MangaReaderChapter[],
  pages: MangaReaderPage[]
): Promise<void> {
  return writeFieldChapters(galleryId, serializeChapters(next, pages)).then(
    () => {
      announce(galleryId, next);
    }
  );
}

/**
 * Subscribes to chapter changes for a gallery, returning an unsubscribe function.
 * The written list is passed directly so listeners need no follow-up fetch.
 *
 * @param fn - The listener called with the gallery id and written chapters
 * @returns A function that unsubscribes the listener
 */
export function watchChapters(
  fn: (galleryId: string, chapters: MangaReaderChapter[]) => void
): () => void {
  listeners.push(fn);

  return () => {
    const at = listeners.indexOf(fn);
    if (at >= 0) listeners.splice(at, 1);
  };
}

/** Tells everyone, over a copy of the listeners: one may unsubscribe as it runs */
function announce(galleryId: string, chapters: MangaReaderChapter[]): void {
  for (const fn of [...listeners]) {
    try {
      fn(galleryId, chapters);
    } catch (error) {
      console.error("[mangaTools] a chapter change listener failed:", error);
    }
  }
}
