/**
 * The Chapters tab's panel content: rows, the single-chapter form or the bulk editor.
 *
 * @packageDocumentation
 */
import { t } from "@/i18n";
import { useLocale } from "@/ui/use-locale";
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { Button } from "@/native/stash";
import { openReader } from "@/features/lightbox/stash/bridge";
import type { MangaReaderPlacedChapter } from "../chapters";
import { BulkEditor } from "./bulk";
import { BulkEditEditor } from "./bulk-edit";
import { ChapterForm, openForm } from "./form";
import { type ChaptersInHand, useChaptersTab } from "./store";

/**
 * Renders the Chapters tab panel for the current gallery.
 *
 * @returns The panel content, or null when no gallery is in hand.
 */
export function ChaptersPanel() {
  useLocale();
  const gallery = useChaptersTab((state) => state.inHand);
  const form = useChaptersTab((state) => state.form);
  const validationError = useChaptersTab((state) => state.validationError);
  const bulkMode = useChaptersTab((state) => state.bulkMode);

  if (!gallery) return null;
  if (bulkMode === "create") return <BulkEditor gallery={gallery} />;
  if (bulkMode === "edit") return <BulkEditEditor gallery={gallery} />;
  if (form) {
    return (
      <ChapterForm
        key={gallery.id + ":" + (form.startPageId ?? "new")}
        gallery={gallery}
        form={form}
        error={validationError}
      />
    );
  }
  return (
    <>
      {gallery.chapters.map((chapter) => (
        <ChapterRow key={chapter.at} gallery={gallery} chapter={chapter} />
      ))}
    </>
  );
}

/** One chapter, drawn the way Stash draws one — its jump link and its Edit link */
function ChapterRow(props: {
  gallery: ChaptersInHand;
  chapter: MangaReaderPlacedChapter;
}) {
  const { gallery, chapter } = props;
  const label =
    (chapter.title.length > 0 ? chapter.title + " - #" : "#") +
    (chapter.at + 1);

  return (
    <div className="manga-reader-chapter-row">
      <hr />
      <div className="row">
        <Button
          type="button"
          variant="link"
          onClick={() =>
            openReader({
              images: gallery.images,
              totalCount: gallery.images.length,
              at: chapter.at,
              canonicalGalleryId: gallery.id,
            })
          }
        >
          <div className="row">{label}</div>
        </Button>
        <Button
          type="button"
          variant="link"
          className="ml-auto"
          onClick={() => openForm(chapter)}
        >
          {t("native.actions.edit")}
        </Button>
      </div>
    </div>
  );
}
