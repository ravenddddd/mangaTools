/**
 * Chapter name formatting helpers for the reader chrome.
 *
 * @packageDocumentation
 */
import { t } from "@/i18n";
import type { MangaReaderPlacedChapter } from "@/features/chapters/chapters";

/** A chapter's name, falling back to its place when the list names none */
export function chapterName(
  chapter: MangaReaderPlacedChapter,
  index: number
): string {
  return chapter.title || t("mangaTools.chapters.number", { n: index + 1 });
}

/** Name a placed chapter by its position in the list, falling back by place */
export function chapterNameIn(
  chapters: MangaReaderPlacedChapter[],
  chapter: MangaReaderPlacedChapter | null
): string {
  if (!chapter) return "";
  const index = chapters.findIndex((entry) => entry.at === chapter.at);
  return chapterName(chapter, index >= 0 ? index : 0);
}
