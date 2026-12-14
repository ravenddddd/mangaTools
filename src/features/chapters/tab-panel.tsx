/** The Chapters tab's panel content: rows, the single-chapter form or the bulk editor. */
import { t } from "@/i18n";
import { useLocale } from "@/i18n/use-locale";
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { takeOver } from "@/features/lightbox/stash/bridge";
import type { MangaReaderPlacedChapter } from "./chapters";
import { ChapterForm, openForm } from "./tab-form";
import { BulkEditor } from "./tab-bulk";
import { useChaptersTab } from "./tab-store";
import type { ChaptersInHand } from "./tab-state";

export function ChaptersPanel() {
  useLocale();
  const gallery = useChaptersTab((state) => state.inHand);
  const form = useChaptersTab((state) => state.form);
  const formError = useChaptersTab((state) => state.formError);
  const formFailure = useChaptersTab((state) => state.formFailure);
  const bulk = useChaptersTab((state) => state.bulk);

  if (!gallery) return null;
  if (bulk) return <BulkEditor gallery={gallery} />;
  if (form) {
    return (
      <ChapterForm
        key={gallery.id + ":" + (form.startPageId ?? "new")}
        gallery={gallery}
        form={form}
        error={formError}
        failure={formFailure}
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
        <button
          type="button"
          className="btn btn-link"
          onClick={() =>
            takeOver({
              images: gallery.images,
              totalCount: gallery.images.length,
              at: chapter.at,
            })
          }
        >
          <div className="row">{label}</div>
        </button>
        <button
          type="button"
          className="btn btn-link ml-auto manga-reader-chapter-edit"
          onClick={() => openForm(chapter)}
        >
          {t("mangaReader.editChapter")}
        </button>
      </div>
    </div>
  );
}
