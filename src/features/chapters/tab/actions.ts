/**
 * Writes and applies chapter edits for the Chapters tab editors.
 *
 * @packageDocumentation
 */
import { t } from "@/i18n";
import { toast } from "@/ui/toast";
import type { MangaReaderChapter } from "../chapters";
import { writeChapters } from "../chapters-write";
import { type ChaptersInHand, useChaptersTab } from "./store";

/**
 * Writes one change; success closes the editor, failure leaves it open and toasts.
 *
 * @param gallery - Gallery whose chapters are being edited
 * @param next - Chapter list to write
 */
export function applyEdit(
  gallery: ChaptersInHand,
  next: MangaReaderChapter[]
): void {
  const store = useChaptersTab.getState();
  if (store.busy) return;
  store.beginWrite();

  writeChapters(gallery.id, next, gallery.pages).then(
    () => {
      useChaptersTab.getState().finishWrite(gallery.id);
    },
    (e: unknown) => {
      // Both editors stay open with what was typed; the toast reports the failure.
      useChaptersTab.getState().failWrite(gallery.id);
      toast(t("mangaTools.chapters.error.writeFailed"), "danger");
      console.error(
        "[mangaReader] could not write this gallery's chapters:",
        e
      );
    }
  );
}
