/** The Chapters tab's bulk editor. */
import { t } from "@/i18n";
import { drawIcon, setIcon } from "@/features/lightbox/chrome/chrome";
import { addChaptersAt, parseChapterList } from "./chapters";
import { applyEdit } from "./tab-form";
import { pagePreview } from "./tab-dom";
import { closeBulk } from "./chapters-tab";
import {
  BULK_CREATE_ID,
  BULK_LIMIT,
  tab,
  type ChaptersInHand,
} from "./tab-state";

/**
 * The bulk editor, in place of the rows.
 *
 * **The two halves are one-way: the box writes the table, and the table writes nothing.**
 * The list is parsed as the box is typed in and the table is rebuilt under it — with the
 * numbers already typed put back, so fixing a typo in the list does not cost the work
 * done below it — and a keystroke in the box *is* the pasted text, so what it says is
 * what the table says. Nothing in the table reaches back up: deleting a row leaves the
 * box alone, and a line deleted that way is gone from the table until the box is edited
 * again, which builds the table from the list afresh. The other way round would mean the
 * table quietly rewriting somebody's pasted text — normalising its bullets away and
 * dropping the lines it did not make rows of — which is not something a box somebody
 * pasted into should do behind them.
 *
 * Nothing here re-renders the panel: the key does not carry the list or the numbers, so
 * no pass can rebuild the box under the cursor.
 *
 * The validity column, and the Create button's count and disabled state, are updated
 * by the inputs' own listeners (`validate`) rather than by the render, which is the
 * shape the single-chapter form already uses for its Save button, and the reason the
 * reader can type a page number and watch the row go green without anything moving.
 *
 * The delete button is `btn-danger`, as Stash's own Delete in that form is, and it
 * removes the *row* — a row that is wrong is deleted, which is how the heading line
 * and any prose that came with the paste are got rid of.
 */
export function drawBulk(panel: HTMLElement, gallery: ChaptersInHand): void {
  const node = document.createElement("form");
  node.setAttribute("novalidate", "");
  node.addEventListener("submit", (event: Event) => event.preventDefault());

  const container = document.createElement("div");
  // No `px-3`, unlike the single-chapter form: this editor is a table, and its rows
  // want the panel's whole width.
  container.className = "form-container";

  const label = document.createElement("label");
  label.className = "form-label";
  label.setAttribute("for", "chapter_list");
  label.textContent = t("mangaReader.bulkPaste");
  container.appendChild(label);

  const area = document.createElement("textarea");
  area.id = "chapter_list";
  area.className = "text-input form-control";
  area.rows = 8;
  container.appendChild(area);

  const table = document.createElement("table");
  table.className = "manga-reader-bulk-table";
  container.appendChild(table);

  // **One note, shown and hidden**, rather than one inserted per keystroke: the
  // message used to be added before the table every time the list went over the
  // limit, and nothing took the earlier ones away, so a long paste left a stack
  // of identical lines.
  const over = document.createElement("div");
  over.className = "manga-reader-bulk-empty";
  over.hidden = true;
  container.insertBefore(over, table);

  const create = document.createElement("button");
  create.type = "button";
  create.id = BULK_CREATE_ID;
  create.className = "btn btn-primary";

  /**
   * The rows as built, in the order they are shown.
   *
   * Held here rather than looked up in the table again: it is this module's own
   * markup, and a walk of it to find the same three nodes on every keystroke is work
   * with nothing behind it. (It is also the plainest DOM — this file builds every
   * other node with `createElement`, and a table is no different.)
   *
   * `line` is the line of the pasted list the row was made from, and it is the row's
   * identity: the rows are sorted by page number and can be deleted, so where a row
   * *is* says nothing about which line it holds — and the numbers typed into them are
   * kept by line (see bulkPages).
   */
  let built: Array<{
    tr: HTMLTableRowElement;
    line: number;
    mark: HTMLSpanElement;
    title: HTMLInputElement;
    page: HTMLInputElement;
  }> = [];

  /** What the table says, one entry per row */
  const rows = (): Array<{ title: string; page: string }> =>
    built.map((row) => ({
      title: row.title.value.trim(),
      page: row.page.value.trim(),
    }));

  /** What is wrong with one row, as a message id, or "" when nothing is */
  const wrongWith = (
    row: { title: string; page: string },
    all: Array<{ title: string; page: string }>,
    at: number
  ): string => {
    if (!row.title) return "mangaReader.bulkNoTitle";
    if (!row.page) return "mangaReader.bulkNoPage";

    const page = Number(row.page);
    // Whole numbers only. A finite `2.5` passes a range test and then indexes
    // nothing (`order[1.5]`), so Create would write nothing while looking valid —
    // and the preview would index `pages[1.5]` and throw.
    if (!Number.isInteger(page) || page < 1 || page > gallery.pages.length) {
      return "mangaReader.bulkPageRange";
    }
    for (let i = 0; i < all.length; i++) {
      if (i !== at && all[i].page === row.page)
        return "mangaReader.bulkPageTwice";
    }
    if (gallery.chapters.some((c) => c.at === page - 1)) {
      return "mangaReader.bulkPageTaken";
    }
    return "";
  };

  /**
   * Re-reads the table and says what it makes of it: the marks, the reasons, and
   * whether Create can be pressed.
   */
  const validate = (): void => {
    const all = rows();
    let good = 0;
    // **Kept by the line the number was typed into, not by where the row is standing.**
    // The rows are sorted by page number and any of them can be deleted, so a row's
    // position says nothing about which line it holds — and a table whose numbers were
    // stored by position would shuffle them all the moment the sort moved anything. The
    // copy is of the array that is already there: a line with no row on the table at the
    // moment keeps the number it had, for the rebuild that brings it back.
    const lined = tab.bulkPages.slice();

    for (let i = 0; i < all.length; i++) {
      const row = built[i];
      if (row) lined[row.line] = all[i].page;
      const wrong = wrongWith(all[i], all, i);
      const mark = built[i]?.mark;
      if (mark) {
        // **Stash's own icons**, drawn by Stash's own component: a glyph typed as
        // text is a different font at a different size, and these two are the whole
        // of what a row says about itself. `setIcon` draws only when the name has
        // changed, which matters here: this runs on every keystroke, in every row.
        setIcon(mark, wrong ? "faTimes" : "faCheck");
        const look = wrong ? "manga-reader-bulk-bad" : "manga-reader-bulk-ok";
        if (mark.className !== look) mark.className = look;
        // **Not `title`**: the reason is shown by this plugin's own bubble, drawn from
        // this attribute by the stylesheet (see .manga-reader-bulk-bad). A `title`
        // would put the browser's bubble *beside* ours.
        if (wrong) mark.setAttribute("data-why", t(wrong));
        else mark.removeAttribute("data-why");
      }
      if (!wrong) good++;
    }

    tab.bulkPages = lined;
    // Nothing to show before there is a list: the box says what it is for, and an
    // empty table with an empty placeholder under it says nothing twice.
    table.hidden = all.length === 0;
    create.disabled = all.length === 0 || good !== all.length;
    create.textContent = t("mangaReader.bulkCreate", { n: all.length });
  };

  /** The table, from the list in the box and the pages already typed */
  const build = (): void => {
    const titles = parseChapterList(area.value);
    table.textContent = "";

    if (titles.length > BULK_LIMIT) {
      // A table is a thing a person edits by hand; past this it wants cutting up.
      //
      // **`built` goes with the table.** The table was emptied just above, but
      // `validate` and Create read the rows through this list — and a list left
      // over from the previous paste is a Create that writes *those* rows' pages,
      // against a box the reader has since replaced. The pages typed by line are
      // kept (see bulkPages): a paste over the limit and Ctrl+Z back should return
      // the table it had, numbers and all.
      built = [];
      over.textContent = t("mangaReader.bulkTooMany");
      over.hidden = false;
      return;
    }
    over.hidden = true;

    const head = document.createElement("tr");
    head.setAttribute("data-head", "");
    ["", "mangaReader.bulkTitle", "mangaReader.bulkPage", ""].forEach(
      (key, at) => {
        const th = document.createElement("th");
        if (key) th.textContent = t(key);
        if (at === 2) th.className = "manga-reader-bulk-page";
        head.appendChild(th);
      }
    );
    table.appendChild(head);

    built = [];

    titles.forEach((title, at) => {
      const tr = document.createElement("tr");

      const valid = document.createElement("td");
      valid.className = "manga-reader-bulk-valid";
      const mark = document.createElement("span");
      valid.appendChild(mark);
      tr.appendChild(valid);

      const titleCell = document.createElement("td");
      const titleInput = document.createElement("input");
      titleInput.type = "text";
      titleInput.className = "text-input form-control";
      titleInput.value = title;
      titleInput.addEventListener("input", validate);
      titleCell.appendChild(titleInput);
      tr.appendChild(titleCell);

      const pageCell = document.createElement("td");
      pageCell.className = "manga-reader-bulk-page";
      const pageInput = document.createElement("input");
      pageInput.type = "number";
      pageInput.className = "text-input form-control";
      pageInput.value = tab.bulkPages[at] ?? "";
      pageInput.addEventListener("input", validate);
      // The row settles into its place when the number is done, not while it is being
      // typed: `change` waits for the field to be left (or for Return), so a number
      // half-written never moves anything under the cursor.
      pageInput.addEventListener("change", place);
      pageCell.appendChild(pageInput);
      tr.appendChild(pageCell);

      // The row's two buttons in a column of their own, with the number's cell left
      // holding a number. A cell that is a number *and* a button is a column with two
      // jobs, and in a table of twenty rows the buttons are then the one thing that
      // lines up straight down its side — which is what the eye runs along when it is
      // looking for the row it has typed a number into. The cell is also what the
      // preview's box is measured from, hence the class rather than a bare `td`.
      const actsCell = document.createElement("td");
      actsCell.className = "manga-reader-bulk-acts";

      // The page the number points at, so it can be looked at without leaving the list
      actsCell.appendChild(pagePreview(gallery, pageInput, actsCell));

      const gone = document.createElement("button");
      gone.type = "button";
      gone.className = "btn btn-danger btn-sm";
      // A glyph rather than the word: the last column holds two buttons now, and the
      // word never fitted in it. The name rides on `aria-label` and the tooltip, so
      // the button is not silent to anybody who cannot see the icon.
      gone.setAttribute("aria-label", t("mangaReader.bulkRemove"));
      gone.setAttribute("title", t("mangaReader.bulkRemove"));
      // Stash's own icon component, drawn by the same helper the lightbox chrome uses:
      // a text glyph would be a different font at a different size.
      drawIcon(gone, "faTrash");
      gone.addEventListener("click", () => {
        const goneAt = built.findIndex((shown) => shown.tr === tr);
        if (goneAt >= 0) built.splice(goneAt, 1);
        tr.remove();
        // **The box above is not touched**, and the number typed into this row is left
        // where it is. This is the one-way rule the editor is built on: the list is the
        // box's, the rows are the table's, and each is edited where it is written. A
        // deleted line therefore stays deleted only until the box is edited, which
        // rebuilds the table from the list — the price of not having the table quietly
        // rewrite somebody's pasted text (and of not having a second copy of the list to
        // keep in step). The number is kept by *line* rather than by position, so the
        // rows above and below this one keep theirs either way.
        validate();
      });
      actsCell.appendChild(gone);
      tr.appendChild(actsCell);

      table.appendChild(tr);
      built.push({ tr, line: at, mark, title: titleInput, page: pageInput });
    });

    // The numbers that came back with the rows put them in order, which is the same
    // thing leaving a page field does — see place.
    place();
  };

  /**
   * Where a row sits once its number is in: the number itself, and everything without
   * one at the end, under the list's own order.
   *
   * **The rows are moved, not rebuilt**, so the field somebody is typing in keeps its
   * focus and its caret — `appendChild` on a node already in the table moves it. And
   * the list's order is what holds between two equal keys, because `sort` is stable:
   * two rows are refused for sharing a page anyway (see bulkPageTwice), so the ties
   * that matter here are the blanks, which stay in the order they were pasted.
   *
   * A number outside the gallery's pages sorts by its value like any other — it reads
   * as "not here", which is where a wrong number belongs.
   */
  const place = (): void => {
    if (built.length < 2) return;

    /** The number a row sorts by, or the end of the table when it has none yet */
    const seat = (row: { page: HTMLInputElement }): number => {
      const n = Number(row.page.value);
      return Number.isFinite(n) && n >= 1 ? n : Number.POSITIVE_INFINITY;
    };

    const order = built.slice().sort((a, b) => seat(a) - seat(b));
    // **Written only when something moves**: this runs inside a pass over the document
    // like everything else here, and moving a node is a change the observer answers
    // with another pass. See the guarded writes in ensureBulkButton.
    let moved = false;
    for (let i = 0; i < order.length; i++) {
      if (order[i] !== built[i]) {
        moved = true;
        break;
      }
    }
    if (!moved) return;

    for (const row of order) table.appendChild(row.tr);
    built = order;
  };

  area.addEventListener("input", () => {
    build();
    validate();
  });

  const buttons = document.createElement("div");
  // `mt-3` rather than a rule of this plugin's own: the gap above the buttons is the
  // one Stash's own forms put there.
  buttons.className = "buttons-container mt-3";
  const row = document.createElement("div");
  row.className = "d-flex";

  create.addEventListener("click", () => {
    const all = rows();
    // An empty table has nothing to cut. The button is disabled in that state,
    // but a disabled button is the browser's guard, not this handler's: a list
    // over the limit empties the table, and "write no chapters" must never turn
    // into a write of whatever the last list held.
    if (all.length === 0) return;
    if (all.some((r, i) => wrongWith(r, all, i))) return;
    createFromList(
      gallery,
      all.map((r) => ({ title: r.title, page: Number(r.page) }))
    );
  });
  row.appendChild(create);

  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "ml-2 btn btn-secondary";
  cancel.textContent = t("mangaReader.cancel");
  cancel.addEventListener("click", closeBulk);
  row.appendChild(cancel);

  buttons.appendChild(row);
  node.appendChild(container);
  node.appendChild(buttons);
  panel.appendChild(node);

  build();
  validate();
}

/**
 * The list as chapters: one write, so one undo.
 *
 * The pages are handed over as positions in the order the tab fetched them, which is
 * what the `#N` on every row counts in — the numbers the reader typed are one-based
 * and this is the only place they become ids.
 *
 * `addChaptersAt` writes nothing at all when any one of them cannot be cut, and the
 * table has already refused every case it can see; this is here for the one it
 * cannot — two surfaces changing the list between a keystroke and the click.
 */
export function createFromList(
  gallery: ChaptersInHand,
  entries: Array<{ title: string; page: number }>
): void {
  const order = gallery.pages.map((page) => page.id);
  const next = addChaptersAt(
    gallery.stored,
    order,
    entries.map((e) => ({ pageId: order[e.page - 1], title: e.title }))
  );

  if (!next) {
    console.error(
      "[mangaReader] those chapters could not be cut, so none were written"
    );
    return;
  }

  tab.bulk = false;
  tab.bulkPages = [];
  applyEdit(gallery, next);
}
