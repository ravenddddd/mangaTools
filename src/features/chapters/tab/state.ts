/** Shapes of the Chapters tab takeover; UI state lives in store.ts. */
import type { MangaReaderChapter, MangaReaderPlacedChapter } from "../chapters";
import type { MangaReaderPage } from "@/features/lightbox/layout/spreads";
import type { LightboxImage } from "@/features/lightbox/stash/stash-lightbox";

export interface ChaptersInHand {
  id: string;
  images: LightboxImage[];
  pages: MangaReaderPage[];
  stored: MangaReaderChapter[];
  chapters: MangaReaderPlacedChapter[];
  importable: MangaReaderChapter[];
  hasOwn: boolean;
}

export interface ChapterFormState {
  startPageId: string | null;
  initialTitle: string;
  initialIndex: string;
}
