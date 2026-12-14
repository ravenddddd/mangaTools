/**
 * The store of the Chapters tab's DOM takeover.
 *
 * A single mutable object, like the rest of the plugin's reader state: the tab is
 * DOM work driven by the observer, not React, and the drawing functions read and
 * write the same handful of facts across modules.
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
export const CLASS_EDIT = "manga-reader-chapter-edit";
export const CLASS_ROW = "manga-reader-chapter-row";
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

export interface ChapterForm {
  startPageId: string | null;
  initialTitle: string;
  initialIndex: string;
  draftTitle?: string;
  draftIndex?: string;
}

export interface ImportControl {
  id: string;
  importable: MangaReaderChapter[];
  pages: MangaReaderPage[];
  own: boolean;
}

export interface TabState {
  renderedFor: string;
  panelInHand: HTMLElement | null;
  inHand: ChaptersInHand | null;
  form: ChapterForm | null;
  formError: string;
  formFailure: string;
  control: HTMLElement | null;
  controlState: "offer" | "confirm" | "busy" | null;
  controlFor: ImportControl | null;
  busy: boolean;
  confirming: boolean;
  bulkButton: HTMLButtonElement | null;
  bulk: boolean;
  bulkPages: string[];
}

export const tab: TabState = {
  renderedFor: "",
  panelInHand: null,
  inHand: null,
  form: null,
  formError: "",
  formFailure: "",
  control: null,
  controlState: null,
  controlFor: null,
  busy: false,
  confirming: false,
  bulkButton: null,
  bulk: false,
  bulkPages: [],
};
