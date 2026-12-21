import { t } from "@/i18n";
import type { MangaReaderPlacedChapter } from "@/features/chapters/chapters";

/** A chapter's name, falling back to its place when the list names none */
export function chapterName(
  chapter: MangaReaderPlacedChapter,
  index: number
): string {
  return chapter.title || t("mangaTools.chapters.number", { n: index + 1 });
}
