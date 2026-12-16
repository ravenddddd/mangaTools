/** The Chapters tab's bulk editor. */
import { t } from "@/i18n";
import { Icon, solidGlyph } from "@/native/stash";
import { React } from "@/ui/react";
import { addChaptersAt, parseChapterList } from "./chapters";
import { pageIndexAt } from "./tab-dom";
import { applyEdit } from "./tab-form";
import { PagePreview } from "./tab-preview";
import { useChaptersTab } from "./tab-store";
import type { ChaptersInHand } from "./tab-state";

const BULK_LIMIT = 64;

interface BulkRow {
  line: number;
  title: string;
  page: string;
}

/**
 * The bulk editor, in place of the rows.
 *
 * **The two halves are one-way: the box writes the table, and the table writes
 * nothing.** The list is parsed as the box is typed in and the table is rebuilt
 * under it — with the numbers already typed put back, so fixing a typo in the list
 * does not cost the work done below it — and a keystroke in the box *is* the pasted
 * text, so what it says is what the table says. Nothing in the table reaches back
 * up: deleting a row leaves the box alone, and a line deleted that way is gone from
 * the table until the box is edited again, which builds the table from the list
 * afresh. The other way round would mean the table quietly rewriting somebody's
 * pasted text — normalising its bullets away and dropping the lines it did not make
 * rows of — which is not something a box somebody pasted into should do behind them.
 *
 * The validity column, and the Create button's count and disabled state, come from
 * the rows on each render.
 */
export function BulkEditor(props: { gallery: ChaptersInHand }) {
  const { gallery } = props;
  const busy = useChaptersTab((state) => state.busy);
  const [text, setText] = React.useState("");
  const [rows, setRows] = React.useState<BulkRow[]>([]);
  const [overLimit, setOverLimit] = React.useState(false);
  // Numbers typed into the table, kept by the pasted line they belong to, so a
  // rebuild from the box does not lose the work done below it.
  const pageByLine = React.useRef<string[]>([]);

  const pagePosition = (row: BulkRow): number => {
    const n = Number(row.page);
    return Number.isFinite(n) && n >= 1 ? n : Number.POSITIVE_INFINITY;
  };

  const ordered = (list: BulkRow[]): BulkRow[] =>
    list.slice().sort((a, b) => pagePosition(a) - pagePosition(b));

  const onText = (value: string): void => {
    setText(value);
    const titles = parseChapterList(value);
    if (titles.length > BULK_LIMIT) {
      // A table is a thing a person edits by hand; past this it wants cutting up.
      setRows([]);
      setOverLimit(true);
      return;
    }
    setOverLimit(false);
    setRows(
      ordered(
        titles.map((title, line) => ({
          line,
          title,
          page: pageByLine.current[line] ?? "",
        }))
      )
    );
  };

  const place = (): void => {
    setRows((list) => {
      if (list.length < 2) return list;
      const next = ordered(list);
      const moved = next.some((row, at) => row !== list[at]);
      return moved ? next : list;
    });
  };

  const trimmed = rows.map((row) => ({
    title: row.title.trim(),
    page: row.page.trim(),
  }));
  const pageIndexes = trimmed.map((row) => pageIndexAt(row.page, gallery));
  const seen = new Set<number>();
  const duplicates = new Set<number>();
  for (const at of pageIndexes) {
    if (at < 0) continue;
    if (seen.has(at)) duplicates.add(at);
    else seen.add(at);
  }
  const issues = trimmed.map((row, at) =>
    rowIssue(gallery, row, pageIndexes[at], duplicates)
  );
  const validCount = issues.filter((issue) => !issue).length;
  const okIcon = solidGlyph("faCheck");
  const badIcon = solidGlyph("faTimes");
  const trashIcon = solidGlyph("faTrash");
  const removeLabel = t("mangaReader.bulkRemove");

  const setTitle = (line: number, title: string): void => {
    setRows((list) =>
      list.map((row) => (row.line === line ? { ...row, title } : row))
    );
  };

  const setPage = (line: number, page: string): void => {
    pageByLine.current[line] = page.trim();
    setRows((list) =>
      list.map((row) => (row.line === line ? { ...row, page } : row))
    );
  };

  const removeRow = (line: number): void => {
    setRows((list) => list.filter((row) => row.line !== line));
  };

  const create = (): void => {
    if (rows.length === 0 || validCount !== rows.length) return;
    createFromList(
      gallery,
      trimmed.map((row) => ({ title: row.title, page: Number(row.page) }))
    );
  };

  return (
    <form noValidate onSubmit={(event) => event.preventDefault()}>
      <div className="form-container">
        <label className="form-label" htmlFor="chapter_list">
          {t("mangaReader.bulkPaste")}
        </label>
        <textarea
          id="chapter_list"
          className="text-input form-control"
          rows={8}
          value={text}
          disabled={busy}
          onChange={(event) => onText(event.currentTarget.value)}
        />
        {overLimit ? (
          <div className="manga-reader-bulk-empty">
            {t("mangaReader.bulkTooMany")}
          </div>
        ) : null}
        <table className="manga-reader-bulk-table" hidden={rows.length === 0}>
          <thead>
            <tr data-head="">
              {["", "mangaReader.bulkTitle", "mangaReader.bulkPage", ""].map(
                (key, at) => (
                  <th
                    key={at}
                    className={at === 2 ? "manga-reader-bulk-page" : undefined}
                  >
                    {key ? t(key) : ""}
                  </th>
                )
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, at) => {
              const issue = issues[at] || "";
              const icon = issue ? badIcon : okIcon;
              return (
                <tr key={row.line}>
                  <td className="manga-reader-bulk-valid">
                    <span
                      className={
                        issue ? "manga-reader-bulk-bad" : "manga-reader-bulk-ok"
                      }
                      data-why={issue ? t(issue) : undefined}
                    >
                      {icon ? <Icon icon={icon} /> : null}
                    </span>
                  </td>
                  <td>
                    <input
                      type="text"
                      className="text-input form-control"
                      value={row.title}
                      disabled={busy}
                      onChange={(event) =>
                        setTitle(row.line, event.currentTarget.value)
                      }
                    />
                  </td>
                  <td className="manga-reader-bulk-page">
                    <input
                      type="number"
                      className="text-input form-control"
                      value={row.page}
                      disabled={busy}
                      onChange={(event) =>
                        setPage(row.line, event.currentTarget.value)
                      }
                      onBlur={place}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") place();
                      }}
                    />
                  </td>
                  <td className="manga-reader-bulk-acts">
                    <PagePreview gallery={gallery} value={row.page} />
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      aria-label={removeLabel}
                      title={removeLabel}
                      disabled={busy}
                      onClick={() => removeRow(row.line)}
                    >
                      {trashIcon ? <Icon icon={trashIcon} /> : null}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="buttons-container mt-3">
        <div className="d-flex">
          <button
            type="button"
            id="manga-reader-bulk-create"
            className="btn btn-primary"
            disabled={busy || rows.length === 0 || validCount !== rows.length}
            onClick={create}
          >
            {t("mangaReader.bulkCreate", { n: rows.length })}
          </button>
          <button
            type="button"
            className="ml-2 btn btn-secondary"
            disabled={busy}
            onClick={() => useChaptersTab.getState().setBulk(false)}
          >
            {t("mangaReader.cancel")}
          </button>
        </div>
      </div>
    </form>
  );
}

/** What is wrong with one row, as a message id, or "" when nothing is */
function rowIssue(
  gallery: ChaptersInHand,
  row: { title: string; page: string },
  at: number,
  duplicates: Set<number>
): string {
  if (!row.title) return "mangaReader.bulkNoTitle";
  if (!row.page) return "mangaReader.bulkNoPage";
  if (at < 0) return "mangaReader.bulkPageRange";
  if (duplicates.has(at)) return "mangaReader.bulkPageTwice";
  if (gallery.chapters.some((c) => c.at === at)) {
    return "mangaReader.bulkPageTaken";
  }
  return "";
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
function createFromList(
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

  applyEdit(gallery, next);
}
