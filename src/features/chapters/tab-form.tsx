/** The Chapters tab's single-chapter form. */
import { t } from "@/i18n";
import { cx } from "@/native/stash";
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
 * The form, in place of the rows.
 *
 * Stash's shape: two `form-group` rows with a label column and a field column, and a
 * buttons row under them. The column widths are written out rather than copied off a
 * native field row — this tab has none to copy from: the form's own rows are Stash's
 * edit page, which is on another tab and not in the document. `col-sm-3`/`col-sm-9`
 * is the split Stash's `renderInputField` uses.
 *
 * The title and the index live in the component's own state, so a failed validation
 * or a write in flight keeps what the reader typed. Opening another chapter mounts a
 * fresh form, and closing unmounts it.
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
            <input
              className="text-input form-control"
              name="title"
              id="title"
              type="text"
              placeholder={t("mangaReader.chapterTitle")}
              value={title}
              disabled={busy}
              onChange={(event) => setTitle(event.currentTarget.value)}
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
            <input
              className={cx("text-input form-control", {
                "is-invalid": Boolean(error),
              })}
              name="image_index"
              id="image_index"
              type="number"
              placeholder={t("mangaReader.chapterIndex")}
              value={index}
              disabled={busy}
              onChange={(event) => setIndex(event.currentTarget.value)}
            />
            <PagePreview gallery={gallery} value={index} />
            <div className="invalid-feedback">{errorText}</div>
          </div>
        </div>
      </div>

      <div className="buttons-container px-3">
        <div className="d-flex">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || (editing && !dirty)}
            onClick={() => submitForm(gallery, form, title, Number(index))}
          >
            {t("mangaReader.save")}
          </button>
          <button
            type="button"
            className="ml-2 btn btn-secondary"
            disabled={busy}
            onClick={closeForm}
          >
            {t("mangaReader.cancel")}
          </button>
          {editing ? (
            <button
              type="button"
              className="ml-auto btn btn-danger"
              disabled={busy}
              onClick={() => deleteChapter(gallery, form)}
            >
              {t("mangaReader.delete")}
            </button>
          ) : null}
        </div>
      </div>
    </form>
  );
}

/**
 * Save: one of the four edits, and a write.
 *
 * A new chapter is one of them; an edit is up to two — a title and a start are
 * different things and either may be what changed — applied one after the other to
 * the same list. What each of them refuses comes back as null, and a refusal is
 * shown in the form rather than written: "already a chapter there" is something the
 * reader can fix, and a field written with the value it already had is noise.
 */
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

  // **By where the chapter begins, not by a page it holds.** The form was opened
  // on a chapter whose start was this page; if the list changed under it (another
  // surface moved or deleted that chapter), the page may now sit inside a
  // different one, and removing by containment would delete a chapter the reader
  // never opened. A start that begins nothing is a stale form, and says so.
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

/**
 * Writes one change and closes the form.
 *
 * What comes back of it is not this function's business: the write announces itself,
 * and the announcement is what asks the server for the list again — for this surface
 * and for any other that was drawing the same gallery. So the tab does not patch its
 * own copy here.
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
 * The form, opened on a chapter or on nothing.
 *
 * Stash's own form opens with the index at 1 whatever the reader was looking at.
 * This one opens on the page they are on, when they are on one of this gallery's
 * pages in the lightbox — the same two fields and the same three buttons, with the
 * one default that somebody reading a book can actually mean.
 */
export function openForm(chapter: MangaReaderPlacedChapter | null): void {
  const store = useChaptersTab.getState();
  const gallery = store.inHand;
  if (!gallery) return;

  store.showForm({
    startPageId: chapter ? (gallery.pages[chapter.at]?.id ?? null) : null,
    initialTitle: chapter?.title ?? "",
    // Both are one-based already: a chapter's index is where it begins counted from
    // one, and the reading page comes back that way too.
    initialIndex: chapter
      ? String(chapter.at + 1)
      : String(indexOfReadingPage(gallery)),
  });
}

/** Where the reader is in this gallery, one-based, or 1 when they are not in it */
function indexOfReadingPage(gallery: ChaptersInHand): number {
  // Asked of the reading half rather than read from the page: the lightbox's own
  // counter is Stash's, and counts in whatever order the lightbox was opened with.
  const id = readingPageIdNow?.(gallery.id);
  if (!id) return 1;

  const at = gallery.pages.findIndex((page) => page.id === id);
  return at < 0 ? 1 : at + 1;
}
