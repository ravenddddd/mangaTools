/**
 * The Chapters tab's UI slice: the gallery in hand, the editors and their flags.
 *
 * One zustand store, so React components read it through selectors while the
 * controller reads and writes it through `getState()`. DOM hosts, panel lookup,
 * fetching and writing stay in the controller.
 */
import { create } from "zustand";
import type { MangaReaderPage } from "@/features/lightbox/layout/spreads";
import type { LightboxImage } from "@/features/lightbox/stash/stash-lightbox";
import {
  placeChapters,
  type MangaReaderChapter,
  type MangaReaderPlacedChapter,
} from "../chapters";

export interface ChaptersInHand {
  id: string;
  images: LightboxImage[];
  pages: MangaReaderPage[];
  /**
   * The chapter list edits start from: the plugin field when `hasOwn` is true,
   * otherwise Stash's rows translated for these pages.
   */
  baseChapters: MangaReaderChapter[];
  chapters: MangaReaderPlacedChapter[];
  importable: MangaReaderChapter[];
  hasOwn: boolean;
}

export interface ChapterFormState {
  startPageId: string | null;
  initialTitle: string;
  initialIndex: string;
}

interface ChaptersTabState {
  inHand: ChaptersInHand | null;
  form: ChapterFormState | null;
  validationError: string;
  busy: boolean;
  confirming: boolean;
  bulk: boolean;
}

interface ChaptersTabStore extends ChaptersTabState {
  reset(): void;
  setGallery(gallery: ChaptersInHand): void;
  chaptersWritten(galleryId: string, written: MangaReaderChapter[]): void;
  showForm(form: ChapterFormState): void;
  hideForm(): void;
  setValidationError(error: string): void;
  setConfirming(confirming: boolean): void;
  setBulk(bulk: boolean): void;
  beginWrite(): void;
  finishWrite(galleryId: string): void;
  failWrite(galleryId: string): void;
  beginImport(): void;
  finishImport(galleryId: string): void;
}

const EMPTY_STATE: ChaptersTabState = {
  inHand: null,
  form: null,
  validationError: "",
  busy: false,
  confirming: false,
  bulk: false,
};

/** Whether one of the editors is on top of the rows */
export function editorsOpen(state: { form: unknown; bulk: boolean }): boolean {
  return state.bulk || state.form !== null;
}

function isEmpty(state: ChaptersTabState): boolean {
  return (
    state.inHand === null &&
    state.form === null &&
    state.validationError === "" &&
    !state.busy &&
    !state.confirming &&
    !state.bulk
  );
}

export const useChaptersTab = create<ChaptersTabStore>((set, get) => ({
  ...EMPTY_STATE,

  reset() {
    if (isEmpty(get())) return;
    set({ ...EMPTY_STATE });
  },

  setGallery(gallery) {
    set({ inHand: gallery });
  },

  chaptersWritten(galleryId, written) {
    const gallery = get().inHand;
    if (!gallery || gallery.id !== galleryId) return;
    set({
      inHand: {
        ...gallery,
        baseChapters: written,
        chapters: placeChapters(written, gallery.pages),
        hasOwn: true,
      },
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

  setConfirming(confirming) {
    if (get().confirming !== confirming) set({ confirming });
  },

  setBulk(bulk) {
    if (get().bulk !== bulk) set({ bulk });
  },

  beginWrite() {
    set({ busy: true });
  },

  finishWrite(galleryId) {
    if (get().inHand?.id !== galleryId) return;
    set({ busy: false, form: null, validationError: "", bulk: false });
  },

  failWrite(galleryId) {
    if (get().inHand?.id !== galleryId) return;
    set({ busy: false });
  },

  beginImport() {
    set({ busy: true, confirming: false });
  },

  finishImport(galleryId) {
    if (get().inHand?.id !== galleryId) return;
    set({ busy: false, confirming: false });
  },
}));
