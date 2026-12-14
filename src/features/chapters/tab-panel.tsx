/** The Chapters tab's panel content: rows, the single-chapter form or the bulk editor. */
import { t } from "@/i18n";
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { takeOver } from "@/features/lightbox/stash/bridge";
import type { MangaReaderPlacedChapter } from "./chapters";
import { ChapterForm, openForm } from "./tab-form";
import { BulkEditor } from "./tab-bulk";
import type { ChaptersInHand, ChapterFormState } from "./tab-state";

export function ChaptersPanel(props: {
  gallery: ChaptersInHand;
  form: ChapterFormState | null;
  formError: string;
  formFailure: string;
  bulk: boolean;
}) {
  if (props.bulk) return <BulkEditor gallery={props.gallery} />;
  if (props.form) {
    return (
      <ChapterForm
        key={props.gallery.id + ":" + (props.form.startPageId ?? "new")}
        gallery={props.gallery}
        form={props.form}
        error={props.formError}
        failure={props.formFailure}
      />
    );
  }
  return (
    <>
      {props.gallery.chapters.map((chapter) => (
        <ChapterRow
          key={chapter.at}
          gallery={props.gallery}
          chapter={chapter}
        />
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
