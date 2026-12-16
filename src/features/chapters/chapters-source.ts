/** A gallery's chapters, from this plugin's field or translated from Stash's rows. */
import { CHAPTER_FIELD_NAME, pickField } from "@/core/fields";
import type { GalleryAnswer } from "@/features/lightbox/stash/stash-lightbox";
import {
  type MangaReaderChapter,
  chaptersFromStash,
  readChapters,
  toFileChapters,
} from "./chapters";

/** The gallery fields the shared chapter read needs. */
export type ChaptersAnswer = Pick<
  GalleryAnswer,
  "customFields" | "stashChapters" | "pages" | "pathIds" | "physical"
>;

export interface GalleryChapters {
  /** What the reader and tab draw: this plugin's list, or Stash's translated. */
  chapters: MangaReaderChapter[];
  /** Stash's rows translated for the current page identity, for re-import. */
  readonly importable: MangaReaderChapter[];
  hasOwn: boolean;
}

/**
 * Reads a gallery's chapters: this plugin's list when readable, otherwise
 * Stash's rows translated against the page identity in hand.
 */
export function chaptersOf(answer: ChaptersAnswer): GalleryChapters {
  // readChapters converts a v1 field to file ids when the pages are file
  // occurrences; a v2 field already holds the right identity.
  const own = readChapters(
    pickField(answer.customFields, CHAPTER_FIELD_NAME) || null,
    answer.pages,
    answer.physical
  );

  let inherited: MangaReaderChapter[] | null = null;
  const importable = (): MangaReaderChapter[] => {
    if (inherited !== null) return inherited;
    if (answer.stashChapters.length === 0) {
      inherited = [];
      return inherited;
    }
    // Stash's numbers count the deduplicated images in path order. In physical
    // mode the caller fetched that list (`pathIds`); without it the pages
    // themselves are that list, and their image ids are what to translate against.
    const translated = chaptersFromStash(
      answer.stashChapters,
      answer.pathIds || answer.pages.map((page) => page.imageId || page.id)
    );
    inherited = answer.physical
      ? toFileChapters(translated, answer.pages)
      : translated;
    return inherited;
  };

  return {
    // An empty list written by this plugin is a cleared gallery and wins over
    // Stash's rows; only null (no field or an unreadable one) falls through.
    chapters: own ?? importable(),
    get importable() {
      return importable();
    },
    hasOwn: own !== null,
  };
}
