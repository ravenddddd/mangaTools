/**
 * The Chapters tab's UI slice: the gallery in hand, the editors and their flags.
 *
 * One zustand store, so React components read it through selectors while the
 * controller reads and writes it through `getState()`. DOM hosts, panel lookup,
 * fetching and writing stay in the controller.
 *
 * @packageDocumentation
 */
import { create } from "zustand";
import type { MangaReaderPage } from "@/features/lightbox/layout/spreads";
import type { LightboxImage } from "@/features/lightbox/stash/stash-lightbox";
import {
  placeChapterList,
  type MangaReaderChapter,
  type MangaReaderPlacedChapter,
} from "../chapters";

/** Gallery pages and chapter state held for the Chapters tab. */
export interface ChaptersInHand {
  /** Gallery id this chapter state belongs to. */
  id: string;
  /** The gallery's images, in display order. */
  images: LightboxImage[];
  /** The gallery's pages, used to place chapters in screen order. */
  pages: MangaReaderPage[];
  /**
   * The chapter list edits start from: the plugin field, or Stash's rows
   * translated for these pages when there is no readable plugin field.
   */
  baseChapters: MangaReaderChapter[];
  /** The base chapters placed in the current page order. */
  chapters: MangaReaderPlacedChapter[];
}

/** Draft values when adding or editing a chapter. */
export interface ChapterFormState {
  /** Page id of the chapter being edited, or null when adding a chapter. */
  startPageId: string | null;
  /** Title the form opens with. */
  initialTitle: string;
  /** One-based index the form opens with, as entered in the form. */
  initialIndex: string;
}

/** Which bulk editor is open over the rows. */
export type BulkMode = "create" | "edit" | null;

interface ChaptersTabState {
  inHand: ChaptersInHand | null;
  form: ChapterFormState | null;
  validationError: string;
  busy: boolean;
  bulkMode: BulkMode;
}

interface ChaptersTabStore extends ChaptersTabState {
  reset(): void;
  setGallery(gallery: Omit<ChaptersInHand, "chapters">): void;
  chaptersWritten(galleryId: string, written: MangaReaderChapter[]): void;
  showForm(form: ChapterFormState): void;
  hideForm(): void;
  setValidationError(error: string): void;
  setBulk(mode: BulkMode): void;
  beginWrite(): void;
  finishWrite(galleryId: string): void;
  failWrite(galleryId: string): void;
}

const EMPTY_STATE: ChaptersTabState = {
  inHand: null,
  form: null,
  validationError: "",
  busy: false,
  bulkMode: null,
};

/**
 * Whether one of the editors is on top of the rows
 *
 * @param state - Tab state with form and bulk mode
 * @returns true when the form or a bulk editor is open
 */
export function editorsOpen(state: {
  form: unknown;
  bulkMode: BulkMode;
}): boolean {
  return state.bulkMode !== null || state.form !== null;
}

function isEmpty(state: ChaptersTabState): boolean {
  return (
    state.inHand === null &&
    state.form === null &&
    state.validationError === "" &&
    !state.busy &&
    state.bulkMode === null
  );
}

function withPlacedChapters(
  gallery: Omit<ChaptersInHand, "chapters">,
  baseChapters: MangaReaderChapter[]
): ChaptersInHand {
  const placed = placeChapterList(baseChapters, gallery.pages);
  return {
    ...gallery,
    baseChapters: placed.baseChapters,
    chapters: placed.chapters,
  };
}

/** Zustand store for the Chapters tab's current gallery and form. */
export const useChaptersTab = create<ChaptersTabStore>((set, get) => ({
  ...EMPTY_STATE,

  reset() {
    if (isEmpty(get())) return;
    set({ ...EMPTY_STATE });
  },

  setGallery(gallery) {
    set({ inHand: withPlacedChapters(gallery, gallery.baseChapters) });
  },

  chaptersWritten(galleryId, written) {
    const gallery = get().inHand;
    if (!gallery || gallery.id !== galleryId) return;
    set({
      inHand: withPlacedChapters(gallery, written),
    });
  },

  showForm(form) {
    set({ form, validationError: "" });
  },

  hideForm() {
    set({ form: null, validationError: "" });
  },

  setValidationError(error) {
    set({ validationError: error });
  },

  setBulk(mode) {
    if (get().bulkMode !== mode) set({ bulkMode: mode });
  },

  beginWrite() {
    set({ busy: true, validationError: "" });
  },

  finishWrite(galleryId) {
    if (get().inHand?.id !== galleryId) return;
    set({ busy: false, form: null, validationError: "", bulkMode: null });
  },

  failWrite(galleryId) {
    if (get().inHand?.id !== galleryId) return;
    set({ busy: false });
  },
}));
