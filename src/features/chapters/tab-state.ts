/** Constants and shapes of the Chapters tab takeover; UI state lives in tab-store. */
import type {
  MangaReaderChapter,
  MangaReaderPlacedChapter,
} from "@/features/chapters/chapters";
import type { MangaReaderPage } from "@/features/lightbox/layout/spreads";
import type { LightboxImage } from "@/features/lightbox/stash/stash-lightbox";

export const SEL_PANEL = ".container";
export const HIDDEN = "data-manga-reader-hidden";
export const IMPORT_ID = "manga-reader-chapters-import";
export const TAKEN = "data-manga-reader-taken";
export const CLASS_EDITING = "manga-reader-chapters-editing";
export const BULK_ID = "manga-reader-chapters-bulk";
export const BULK_CREATE_ID = "manga-reader-bulk-create";
export const BULK_LIMIT = 64;

export interface ChaptersInHand {
  id: string;
  images: LightboxImage[];
  pages: MangaReaderPage[];
  stored: MangaReaderChapter[];
  chapters: MangaReaderPlacedChapter[];
  importable: MangaReaderChapter[];
  own: boolean;
}

export interface ChapterFormState {
  startPageId: string | null;
  initialTitle: string;
  initialIndex: string;
}
