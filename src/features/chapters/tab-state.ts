/**
 * Shared state of the Chapters tab controller and its React components.
 *
 * A single mutable object, like the rest of the plugin's reader state: the
 * controller writes it and redraws the mounted roots, while the components read
 * their props from it.
 */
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

export interface TabState {
  renderedGallery: ChaptersInHand | null;
  panelInHand: HTMLElement | null;
  inHand: ChaptersInHand | null;
  form: ChapterFormState | null;
  formError: string;
  formFailure: string;
  busy: boolean;
  confirming: boolean;
  bulk: boolean;
}

export const tab: TabState = {
  renderedGallery: null,
  panelInHand: null,
  inHand: null,
  form: null,
  formError: "",
  formFailure: "",
  busy: false,
  confirming: false,
  bulk: false,
};
