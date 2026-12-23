/**
 * A gallery's chapters, from this plugin's field or translated from Stash's rows.
 *
 * @packageDocumentation
 */
import {
  CHAPTER_FIELD_NAME,
  chapterManagementActive,
  pickField,
} from "@/core/fields";
import type { GalleryAnswer } from "@/features/lightbox/stash/stash-lightbox";
import {
  type MangaReaderChapter,
  chaptersFromStash,
  pageImageId,
  readChapters,
  toFileChapters,
} from "./chapters";

/** The gallery fields the shared chapter read needs. */
export type ChaptersAnswer = Pick<
  GalleryAnswer,
  "customFields" | "stashChapters" | "pages" | "pathIds" | "physical"
>;

/**
 * Reads a gallery's chapters: this plugin's list when readable, otherwise
 * Stash's rows translated against the canonical page identity in hand.
 *
 * @param answer - The gallery fields, Stash chapters and page identities to read from
 * @returns The gallery's chapters for the reader
 */
export function chaptersOf(answer: ChaptersAnswer): MangaReaderChapter[] {
  const own = chapterManagementActive()
    ? readChapters(
        pickField(answer.customFields, CHAPTER_FIELD_NAME) || null,
        answer.pages,
        answer.physical
      )
    : null;

  // An empty list written by this plugin is a cleared gallery and wins over
  // Stash's rows; only null (no field or an unreadable one) falls through.
  if (own !== null) return own;

  // Stash's numbers count the deduplicated images in path order. In physical
  // mode the caller fetched that list (`pathIds`); without it the pages
  // themselves are that list, and their image ids are what to translate against.
  const translated = chaptersFromStash(
    answer.stashChapters,
    answer.pathIds || answer.pages.map(pageImageId)
  );
  return answer.physical
    ? toFileChapters(translated, answer.pages)
    : translated;
}
