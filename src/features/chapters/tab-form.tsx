/** The Chapters tab's single-chapter form. */
import { t } from "@/i18n";
import { Button, cx, FormControl } from "@/native/stash";
import { React } from "@/ui/react";
import {
  type MangaReaderChapter,
  type MangaReaderPlacedChapter,
  addChapterAt,
  moveChapterStart,
  removeChapterStartingAt,
  renameChapterAt,
} from "./chapters";
import { writeChapters } from "./chapters-write";
import { pageIndexAt } from "./tab-dom";
import { PagePreview } from "./tab-preview";
import { useChaptersTab } from "./tab-store";
import type { ChaptersInHand, ChapterFormState } from "./tab-state";
import { readingPageIdNow } from "@/features/lightbox/takeover";
import { toast } from "@/ui/toast";

/**
 * The single-chapter form, in place of the rows. Mirrors Stash's form layout; its
 * local state survives validation and failed writes while the form stays mounted.
 */
export function ChapterForm(props: {
  gallery: ChaptersInHand;
  form: ChapterFormState;
  error: string;
}) {
  const { gallery, form, error } = props;
  const editing = form.startPageId !== null;
  const busy = useChaptersTab((state) => state.busy);
  const [title, setTitle] = React.useState(form.initialTitle);
  const [index, setIndex] = React.useState(form.initialIndex);
  const dirty = title !== form.initialTitle || index !== form.initialIndex;
  const errorText = error ? t(error) : "";

  return (
    <form noValidate onSubmit={(event) => event.preventDefault()}>
      <div className="form-container px-3">
        <div className="form-group row" data-field="title">
          <label className="form-label col-form-label col-sm-3" htmlFor="title">
            {t("mangaReader.chapterTitle")}
          </label>
          <div className="col-sm-9">
            <FormControl
              className="text-input"
              name="title"
              id="title"
              type="text"
              placeholder={t("mangaReader.chapterTitle")}
              value={title}
              disabled={busy}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setTitle(event.currentTarget.value)
              }
            />
            <div className="invalid-feedback" />
          </div>
        </div>

        <div className="form-group row" data-field="image_index">
          <label
            className="form-label col-form-label col-sm-3"
            htmlFor="image_index"
          >
            {t("mangaReader.chapterIndex")}
          </label>
          <div className="col-sm-9 manga-reader-chapter-page">
            <FormControl
              className={cx("text-input", { "is-invalid": Boolean(error) })}
              name="image_index"
              id="image_index"
              type="number"
              placeholder={t("mangaReader.chapterIndex")}
              value={index}
              disabled={busy}
              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                setIndex(event.currentTarget.value)
              }
            />
            <PagePreview gallery={gallery} value={index} />
            <div className="invalid-feedback">{errorText}</div>
          </div>
        </div>
      </div>

      <div className="buttons-container px-3">
        <div className="d-flex">
          <Button
            type="button"
            variant="primary"
            disabled={busy || (editing && !dirty)}
            onClick={() => submitForm(gallery, form, title, Number(index))}
          >
            {t("mangaReader.save")}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="ml-2"
            disabled={busy}
            onClick={closeForm}
          >
            {t("mangaReader.cancel")}
          </Button>
          {editing ? (
            <Button
              type="button"
              variant="danger"
              className="ml-auto"
              disabled={busy}
              onClick={() => deleteChapter(gallery, form)}
            >
              {t("mangaReader.delete")}
            </Button>
          ) : null}
        </div>
      </div>
    </form>
  );
}

/** Saves a new chapter, or renames and/or moves an existing one, then writes. */
function submitForm(
  gallery: ChaptersInHand,
  current: ChapterFormState,
  title: string,
  index: number
): void {
  const store = useChaptersTab.getState();
  const at = pageIndexAt(String(index), gallery);
  if (at < 0) {
    store.setValidationError("mangaReader.chapterIndexRange");
    return;
  }

  const order = gallery.pages.map((page) => page.id);
  const pageId = gallery.pages[at].id;

  if (current.startPageId === null) {
    const next = addChapterAt(gallery.stored, order, pageId, title);
    if (!next) {
      store.setValidationError("mangaReader.chapterStartTaken");
      return;
    }

    applyEdit(gallery, next);
    return;
  }

  let next: MangaReaderChapter[] | null = gallery.stored;
  if (title !== current.initialTitle) {
    next = renameChapterAt(next, order, current.startPageId, title);
  }
  if (next && index !== Number(current.initialIndex)) {
    next = moveChapterStart(next, order, current.startPageId, pageId);
  }

  if (!next) {
    store.setValidationError("mangaReader.chapterNoSuch");
    return;
  }

  if (next === gallery.stored) {
    // Nothing changed after all — the buttons say otherwise, but a form that wrote
    // the value it already had would be a write nobody asked for.
    closeForm();
    return;
  }

  applyEdit(gallery, next);
}

/** Delete, which takes the chapter away and leaves its pages owned by nobody */
function deleteChapter(
  gallery: ChaptersInHand,
  current: ChapterFormState
): void {
  if (!current.startPageId) return;

  // Match the chapter's recorded start, not the page it now holds, so a stale form
  // cannot delete a different chapter.
  const next = removeChapterStartingAt(
    gallery.stored,
    gallery.pages.map((page) => page.id),
    current.startPageId
  );

  if (!next) {
    useChaptersTab.getState().setValidationError("mangaReader.chapterNoSuch");
    return;
  }

  applyEdit(gallery, next);
}

/** Writes one change; success closes the editor, failure leaves it open and toasts. */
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
      toast(t("mangaReader.chapterWriteFailed"), "danger");
      console.error(
        "[mangaReader] could not write this gallery's chapters:",
        e
      );
    }
  );
}

/** Closes the form without writing anything */
function closeForm(): void {
  useChaptersTab.getState().hideForm();
}

/**
 * Opens the form on a chapter's start, or for a new chapter on the page being read
 * (page 1 when the reader is not in this gallery).
 */
export function openForm(chapter: MangaReaderPlacedChapter | null): void {
  const store = useChaptersTab.getState();
  const gallery = store.inHand;
  if (!gallery) return;

  store.showForm({
    startPageId: chapter ? (gallery.pages[chapter.at]?.id ?? null) : null,
    initialTitle: chapter?.title ?? "",
    initialIndex: chapter
      ? String(chapter.at + 1)
      : String(indexOfReadingPage(gallery)),
  });
}

/** Where the reader is in this gallery, one-based, or 1 when they are not in it */
function indexOfReadingPage(gallery: ChaptersInHand): number {
  // Ask the reading half: Stash's counter counts in the order the lightbox was
  // opened, not this gallery's path order.
  const id = readingPageIdNow?.(gallery.id);
  if (!id) return 1;

  const at = gallery.pages.findIndex((page) => page.id === id);
  return at < 0 ? 1 : at + 1;
}
