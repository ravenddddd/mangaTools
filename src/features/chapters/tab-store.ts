/**
 * The Chapters tab's UI slice: the gallery in hand, the editors and their flags.
 *
 * One zustand store, so React components read it through selectors while the
 * controller reads and writes it through `getState()`. DOM hosts, panel lookup,
 * fetching and writing stay in the controller.
 */
import { create } from "zustand";
import { placeChapters, type MangaReaderChapter } from "./chapters";
import type { ChaptersInHand, ChapterFormState } from "./tab-state";

interface ChaptersTabState {
  inHand: ChaptersInHand | null;
  form: ChapterFormState | null;
  formError: string;
  formFailure: string;
  busy: boolean;
  confirming: boolean;
  bulk: boolean;
}

interface ChaptersTabStore extends ChaptersTabState {
  reset(): void;
  setGallery(gallery: ChaptersInHand): void;
  chaptersWritten(galleryId: string, stored: MangaReaderChapter[]): void;
  showForm(form: ChapterFormState): void;
  hideForm(): void;
  setFormError(error: string): void;
  setConfirming(confirming: boolean): void;
  setBulk(bulk: boolean): void;
  beginWrite(): void;
  finishWrite(galleryId: string): void;
  failEdit(galleryId: string, message: string): void;
  beginImport(): void;
  finishImport(galleryId: string): void;
}

const EMPTY_STATE: ChaptersTabState = {
  inHand: null,
  form: null,
  formError: "",
  formFailure: "",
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
    state.formError === "" &&
    state.formFailure === "" &&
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

  chaptersWritten(galleryId, stored) {
    const gallery = get().inHand;
    if (!gallery || gallery.id !== galleryId) return;
    set({
      inHand: {
        ...gallery,
        stored,
        chapters: placeChapters(stored, gallery.pages),
        own: true,
      },
    });
  },

  showForm(form) {
    set({ form, formError: "", formFailure: "" });
  },

  hideForm() {
    set({ form: null, formError: "", formFailure: "" });
  },

  setFormError(error) {
    set({ formError: error });
  },

  setConfirming(confirming) {
    if (get().confirming !== confirming) set({ confirming });
  },

  setBulk(bulk) {
    if (get().bulk !== bulk) set({ bulk });
  },

  beginWrite() {
    set({ busy: true, formFailure: "" });
  },

  finishWrite(galleryId) {
    if (get().inHand?.id !== galleryId) return;
    set({ busy: false, form: null, formError: "", formFailure: "" });
  },

  failEdit(galleryId, message) {
    if (get().inHand?.id !== galleryId) return;
    set({ busy: false, formFailure: message });
  },

  beginImport() {
    set({ busy: true, confirming: false });
  },

  finishImport(galleryId) {
    if (get().inHand?.id !== galleryId) return;
    set({ busy: false, confirming: false });
  },
}));
