/**
 * The Chapters tab's bulk editor.
 *
 * @packageDocumentation
 */
import { t } from "@/i18n";
import { Button, FormControl, Icon, solidGlyph } from "@/native/stash";
import { React } from "@/ui/react";
import { Tip } from "@/ui/tip";
import {
  addChaptersAt,
  type ParsedChapterLine,
  parseChapterLines,
} from "../chapters";
import { applyEdit } from "./actions";
import { pageIndexAt } from "./dom";
import { PagePreview } from "./preview";
import { type ChaptersInHand, useChaptersTab } from "./store";

interface BulkRow {
  line: number;
  title: string;
  page: string;
}

/**
 * The bulk editor. The paste box rebuilds the table one way only, preserving page
 * numbers typed by line; edits in the table never rewrite the pasted text. Row
 * validity, the Create count and its disabled state come from the rows on render.
 *
 * @param props - Gallery whose chapters are being created
 * @returns The bulk editor form
 */
export function BulkEditor(props: { gallery: ChaptersInHand }) {
  const { gallery } = props;
  const busy = useChaptersTab((state) => state.busy);
  const [text, setText] = React.useState("");
  const [rows, setRows] = React.useState<BulkRow[]>([]);
  // Numbers typed into the table, keyed by the raw parsed line (including blank
  // lines) and remapped when the text changes so they stay with their titles.
  const pageByLine = React.useRef(new Map<number, string>());
  const parsedRows = React.useRef<ParsedChapterLine[]>([]);

  const pagePosition = (row: BulkRow): number => {
    const n = Number(row.page);
    return Number.isFinite(n) && n >= 1 ? n : Number.POSITIVE_INFINITY;
  };

  const ordered = (list: BulkRow[]): BulkRow[] =>
    list.slice().sort((a, b) => pagePosition(a) - pagePosition(b));

  const onText = (value: string): void => {
    setText(value);
    const parsed = parseChapterLines(value);
    const pages = remapRowPages(parsedRows.current, parsed, pageByLine.current);
    parsedRows.current = parsed;
    pageByLine.current = pages;
    setRows(
      ordered(
        parsed.map((row) => ({
          line: row.line,
          title: row.title,
          page: pages.get(row.line) ?? "",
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
  const removeLabel = t("native.actions.delete");

  const setTitle = (line: number, title: string): void => {
    setRows((list) =>
      list.map((row) => (row.line === line ? { ...row, title } : row))
    );
  };

  const setPage = (line: number, page: string): void => {
    pageByLine.current.set(line, page.trim());
    setRows((list) =>
      list.map((row) => (row.line === line ? { ...row, page } : row))
    );
  };

  const removeRow = (line: number): void => {
    pageByLine.current.delete(line);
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
          {t("mangaTools.chapters.bulk.paste")}
        </label>
        <FormControl
          as="textarea"
          id="chapter_list"
          className="text-input"
          rows={8}
          value={text}
          disabled={busy}
          onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) =>
            onText(event.currentTarget.value)
          }
        />
        <table className="manga-reader-bulk-table" hidden={rows.length === 0}>
          <thead>
            <tr data-head="">
              {["", "native.title", "mangaTools.chapters.bulk.page", ""].map(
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
              const why = issue ? t(issue) : "";
              const icon = issue ? badIcon : okIcon;
              const mark = (
                <span
                  className={
                    issue ? "manga-reader-bulk-bad" : "manga-reader-bulk-ok"
                  }
                  role={issue ? "img" : undefined}
                  aria-label={issue ? why : undefined}
                  tabIndex={issue ? 0 : undefined}
                >
                  <Icon icon={icon} />
                </span>
              );
              return (
                <tr key={row.line}>
                  <td className="manga-reader-bulk-valid">
                    {issue ? <Tip label={why}>{mark}</Tip> : mark}
                  </td>
                  <td>
                    <FormControl
                      type="text"
                      className="text-input"
                      value={row.title}
                      disabled={busy}
                      onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                        setTitle(row.line, event.currentTarget.value)
                      }
                    />
                  </td>
                  <td className="manga-reader-bulk-page">
                    <FormControl
                      type="number"
                      className="text-input"
                      value={row.page}
                      disabled={busy}
                      onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                        setPage(row.line, event.currentTarget.value)
                      }
                      onBlur={place}
                      onKeyDown={(event: React.KeyboardEvent) => {
                        if (event.key === "Enter") place();
                      }}
                    />
                  </td>
                  <td className="manga-reader-bulk-acts">
                    <PagePreview gallery={gallery} value={row.page} />
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      aria-label={removeLabel}
                      title={removeLabel}
                      disabled={busy}
                      onClick={() => removeRow(row.line)}
                    >
                      {trashIcon ? <Icon icon={trashIcon} /> : null}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="buttons-container mt-3">
        <div className="d-flex">
          <Button
            type="button"
            id="manga-reader-bulk-create"
            variant="primary"
            disabled={busy || rows.length === 0 || validCount !== rows.length}
            onClick={create}
          >
            {t("mangaTools.chapters.bulk.create", { n: rows.length })}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="ml-2"
            disabled={busy}
            onClick={() => useChaptersTab.getState().setBulk(false)}
          >
            {t("native.actions.cancel")}
          </Button>
        </div>
      </div>
    </form>
  );
}

/**
 * Moves page numbers from old parsed rows to new ones. Titled rows are matched
 * by title with LCS; unmatched rows inside each gap are paired by position, so
 * editing a title in place keeps its page number.
 */
function remapRowPages(
  oldRows: ParsedChapterLine[],
  newRows: ParsedChapterLine[],
  pages: Map<number, string>
): Map<number, string> {
  const next = new Map<number, string>();
  if (pages.size === 0) return next;

  const carry = (from: ParsedChapterLine, to: ParsedChapterLine) => {
    const page = pages.get(from.line);
    if (page !== undefined) next.set(to.line, page);
  };

  const n = oldRows.length;
  const m = newRows.length;
  let start = 0;
  while (
    start < n &&
    start < m &&
    oldRows[start].title === newRows[start].title
  ) {
    carry(oldRows[start], newRows[start]);
    start++;
  }
  let endO = n;
  let endN = m;
  while (
    endO > start &&
    endN > start &&
    oldRows[endO - 1].title === newRows[endN - 1].title
  ) {
    endO--;
    endN--;
    carry(oldRows[endO], newRows[endN]);
  }

  const oldMid = oldRows.slice(start, endO);
  const newMid = newRows.slice(start, endN);
  const rows = oldMid.length;
  const cols = newMid.length;
  const lcs = Array.from({ length: rows + 1 }, () => new Int32Array(cols + 1));
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = cols - 1; j >= 0; j--) {
      lcs[i][j] =
        oldMid[i].title === newMid[j].title
          ? lcs[i + 1][j + 1] + 1
          : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const pairGap = (o0: number, o1: number, n0: number, n1: number) => {
    const length = Math.min(o1 - o0, n1 - n0);
    for (let k = 0; k < length; k++) {
      carry(oldRows[start + o0 + k], newRows[start + n0 + k]);
    }
  };

  let prevO = 0;
  let prevN = 0;
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (oldMid[i].title === newMid[j].title) {
      pairGap(prevO, i, prevN, j);
      carry(oldRows[start + i], newRows[start + j]);
      prevO = i + 1;
      prevN = j + 1;
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  pairGap(prevO, rows, prevN, cols);
  return next;
}

/** What is wrong with one row, as a message id, or "" when nothing is */
function rowIssue(
  gallery: ChaptersInHand,
  row: { title: string; page: string },
  at: number,
  duplicates: Set<number>
): string {
  if (!row.title) return "mangaTools.chapters.bulk.noTitle";
  if (!row.page) return "mangaTools.chapters.bulk.noPage";
  if (at < 0) return "mangaTools.chapters.bulk.pageRange";
  if (duplicates.has(at)) return "mangaTools.chapters.bulk.pageTwice";
  if (gallery.chapters.some((c) => c.at === at)) {
    return "mangaTools.chapters.bulk.pageTaken";
  }
  return "";
}

/**
 * Creates the listed chapters in one write. Page numbers are one-based positions in
 * the order the tab fetched; `addChaptersAt` aborts the whole list on a conflict.
 */
function createFromList(
  gallery: ChaptersInHand,
  entries: Array<{ title: string; page: number }>
): void {
  const order = gallery.pages.map((page) => page.id);
  const next = addChaptersAt(
    gallery.baseChapters,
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
