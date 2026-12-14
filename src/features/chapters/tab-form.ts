/** The Chapters tab's single-chapter form. */
import { t } from "@/i18n";
import {
  type MangaReaderChapter,
  type MangaReaderPlacedChapter,
  addChapterAt,
  moveChapterStart,
  removeChapterStartingAt,
  renameChapterAt,
} from "./chapters";
import { writeChapters } from "./chapters-edit";
import { pagePreview } from "./tab-dom";
import { redraw } from "./chapters-tab";
import { tab, type ChaptersInHand } from "./tab-state";
import * as mtTakeover from "@/features/lightbox/takeover";

/**
 * The form, in place of the rows.
 *
 * Stash's shape: two `form-group` rows with a label column and a field column, and a
 * buttons row under them. The column widths are written out rather than copied off a
 * native field row — this tab has none to copy from: the form's own rows are Stash's
 * edit page, which is on another tab and not in the document. `col-sm-3`/`col-sm-9`
 * is the split Stash's `renderInputField` uses, and the README records what happened
 * the last time one of these widths was guessed: it was a breakpoint Stash's build
 * did not have.
 *
 * Built fresh whenever the key changes, which is only ever on opening, saving,
 * cancelling or failing — never on a keystroke. That is what lets the fields keep
 * what was typed in them without a state of their own.
 */
export function drawForm(panel: HTMLElement, gallery: ChaptersInHand): void {
  const editing = !!tab.form?.startPageId;

  const node = document.createElement("form");
  node.setAttribute("novalidate", "");
  // Nothing here submits anything — the buttons are handled — but a form that could
  // reload the page is not a form to leave lying about.
  node.addEventListener("submit", (event: Event) => event.preventDefault());

  const container = document.createElement("div");
  container.className = "form-container px-3";

  // The draft when there is one: a form rebuilt while a write is in flight, or
  // after it failed, must not replace what the reader typed with what the form
  // opened with. The draft is dropped with the form.
  const titleField = field(
    container,
    "mangaReader.chapterTitle",
    "title",
    "text",
    tab.form?.draftTitle ?? tab.form?.initialTitle ?? ""
  );
  const indexField = field(
    container,
    "mangaReader.chapterIndex",
    "image_index",
    "number",
    tab.form?.draftIndex ?? tab.form?.initialIndex ?? "1"
  );

  node.appendChild(container);

  // The page the number names, shown the way the bulk table shows it — hovering the
  // button draws it, clicking opens the lightbox there. Which is the same page Save
  // would use, because both ask pageAt. The column is the box's positioning context,
  // and the class is what says so (see .manga-reader-chapter-page in mangaReader.css).
  indexField.column.classList.add("manga-reader-chapter-page");
  indexField.column.insertBefore(
    pagePreview(gallery, indexField.input, indexField.column),
    indexField.error
  );

  // Every refusal this form can have is about where the chapter begins — a page that
  // already starts one, a page this gallery has not got, a chapter that is gone —
  // so they all land on that field, which is where the answer is wrong.
  if (tab.formError) refuse(indexField.error, t(tab.formError));

  const title = titleField.input;
  const index = indexField.input;

  const buttons = document.createElement("div");
  buttons.className = "buttons-container px-3";
  const buttonsRow = document.createElement("div");
  buttonsRow.className = "d-flex";

  const save = document.createElement("button");
  save.type = "button";
  save.className = "btn btn-primary";
  save.textContent = t("mangaReader.save");
  // Stash's own rule, and worth keeping: an edit is only worth saving once something
  // has changed. A *new* chapter is worth making with what the form already says.
  const settle = () => {
    const dirty =
      title.value !== tab.form?.initialTitle ||
      index.value !== tab.form?.initialIndex;
    save.disabled = editing ? !dirty : false;
  };
  title.addEventListener("input", settle);
  index.addEventListener("input", settle);
  settle();
  save.addEventListener("click", () =>
    submitForm(title.value, Number(index.value), index.value)
  );
  buttonsRow.appendChild(save);

  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "ml-2 btn btn-secondary";
  cancel.textContent = t("mangaReader.cancel");
  cancel.addEventListener("click", closeForm);
  buttonsRow.appendChild(cancel);

  if (editing) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "ml-auto btn btn-danger";
    remove.textContent = t("mangaReader.delete");
    remove.addEventListener("click", deleteChapter);
    buttonsRow.appendChild(remove);
  }

  // A write that did not reach the server is not about either field, so it gets
  // its own line rather than marking one of them: the draft is still what the
  // reader typed, and the words say what happened.
  if (tab.formFailure) {
    const failed = document.createElement("div");
    failed.className = "invalid-feedback d-block";
    failed.textContent = t(tab.formFailure);
    buttons.appendChild(failed);
  }

  buttons.appendChild(buttonsRow);
  node.appendChild(buttons);
  panel.appendChild(node);
}

/**
 * One field, as Stash's own `renderInputField` renders one.
 *
 * Markup for markup, because a form that merely *looks* like Stash's is a form that
 * drifts from it: the label and the input point at each other by `for` and `id`, the
 * placeholder is the label again, the class list is `text-input form-control` in that
 * order, and the error is the empty `.invalid-feedback` Bootstrap shows when the
 * input carries `is-invalid`. Which is what the field's own form — the one on the
 * edit tab — comes out as, so the two are the same form to anything that reads them.
 *
 * The two ids are Stash's own (`title`, `image_index`). A page has one of these forms
 * at a time: the edit tab's is mounted on the edit tab, this one on the Chapters tab.
 */
export function field(
  parent: HTMLElement,
  labelId: string,
  name: string,
  type: string,
  value: string
): { input: HTMLInputElement; error: HTMLElement; column: HTMLElement } {
  const group = document.createElement("div");
  group.className = "form-group row";
  group.setAttribute("data-field", name);

  const label = document.createElement("label");
  label.className = "form-label col-form-label col-sm-3";
  label.setAttribute("for", name);
  label.textContent = t(labelId);
  group.appendChild(label);

  const column = document.createElement("div");
  column.className = "col-sm-9";

  const input = document.createElement("input");
  input.className = "text-input form-control";
  input.setAttribute("name", name);
  input.setAttribute("id", name);
  input.type = type;
  input.placeholder = t(labelId);
  input.value = value;
  column.appendChild(input);

  const error = document.createElement("div");
  error.className = "invalid-feedback";
  column.appendChild(error);

  group.appendChild(column);
  parent.appendChild(group);

  return { input, error, column };
}

/**
 * What a refused save looks like: the field marked, and the reason under it.
 *
 * Both halves are Bootstrap's own: `is-invalid` on the input and the words in the
 * `.invalid-feedback` beside it. This is also why nothing else is drawn for it — an
 * error line of this plugin's own would be a second way for the same form to say the
 * same thing.
 */
export function refuse(error: HTMLElement | null, message: string): void {
  // **The field's input, found as an input** rather than as the column's first child:
  // the page field has a preview button beside its number, and a position would be one
  // more thing that has to stay true about markup this file builds elsewhere.
  const input = error?.parentNode?.querySelector(
    "input"
  ) as HTMLInputElement | null;
  if (!error || !input) return;

  input.classList.add("is-invalid");
  error.textContent = message;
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
export function submitForm(
  title: string,
  index: number,
  rawIndex: string
): void {
  const gallery = tab.inHand;
  const current = tab.form;
  if (!gallery || !current) return;

  if (!Number.isInteger(index) || index < 1 || index > gallery.pages.length) {
    tab.formError = "mangaReader.chapterIndexRange";
    redraw();
    return;
  }

  const order = gallery.pages.map((page) => page.id);
  const pageId = gallery.pages[index - 1].id;

  if (current.startPageId === null) {
    const next = addChapterAt(gallery.stored, order, pageId, title);
    if (!next) {
      tab.formError = "mangaReader.chapterStartTaken";
      redraw();
      return;
    }

    applyEdit(gallery, next, { title, index: rawIndex });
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
    tab.formError = "mangaReader.chapterNoSuch";
    redraw();
    return;
  }

  if (next === gallery.stored) {
    // Nothing changed after all — the buttons say otherwise, but a form that wrote
    // the value it already had would be a write nobody asked for.
    closeForm();
    return;
  }

  applyEdit(gallery, next, { title, index: rawIndex });
}

/** Delete, which takes the chapter away and leaves its pages owned by nobody */
export function deleteChapter(): void {
  const gallery = tab.inHand;
  const current = tab.form;
  if (!gallery || !current?.startPageId) return;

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
    tab.formError = "mangaReader.chapterNoSuch";
    redraw();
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
 * own copy here. It did, while the only write was its own import; a list that two
 * surfaces can change is a list worth reading back.
 */
export function applyEdit(
  gallery: ChaptersInHand,
  next: MangaReaderChapter[],
  draft?: { title: string; index: string }
): void {
  tab.busy = true;
  tab.formFailure = "";
  // **The typing is in the inputs, and `busy` is in the render key** — so the
  // redraw below rebuilds this form, and without a record of the draft it would
  // rebuild it from the values the form opened with. The write may then fail,
  // and the reader would be looking at their typing replaced by the old words
  // with nothing saying why.
  if (draft && tab.form) {
    tab.form = {
      ...tab.form,
      draftTitle: draft.title,
      draftIndex: draft.index,
    };
  }
  redraw();

  writeChapters(gallery.id, next, gallery.pages).then(
    () => {
      tab.busy = false;
      closeForm();
    },
    (e: unknown) => {
      tab.busy = false;
      // The form stays open, with the draft, and says the write did not happen.
      tab.formFailure = "mangaReader.chapterWriteFailed";
      console.error(
        "[mangaReader] could not write this gallery's chapters:",
        e
      );
      redraw();
    }
  );
}

/** Closes the form without writing anything */
export function closeForm(): void {
  tab.form = null;
  tab.formError = "";
  tab.formFailure = "";
  redraw();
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
  const gallery = tab.inHand;
  if (!gallery) return;

  tab.form = {
    startPageId: chapter ? (gallery.pages[chapter.at]?.id ?? null) : null,
    initialTitle: chapter?.title ?? "",
    // Both are one-based already: a chapter's index is where it begins counted from
    // one, and the reading page comes back that way too.
    initialIndex: chapter
      ? String(chapter.at + 1)
      : String(indexOfReadingPage(gallery)),
  };
  tab.formError = "";
  tab.formFailure = "";
  redraw();
}

/** Where the reader is in this gallery, one-based, or 1 when they are not in it */
export function indexOfReadingPage(gallery: ChaptersInHand): number {
  // Asked of the reading half rather than read from the page: the lightbox's own
  // counter is Stash's, and counts in whatever order the lightbox was opened with.
  const id = mtTakeover.readingPageIdNow?.(gallery.id);
  if (!id) return 1;

  const at = gallery.pages.findIndex((page) => page.id === id);
  return at < 0 ? 1 : at + 1;
}
