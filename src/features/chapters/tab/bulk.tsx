/** The Chapters tab's bulk editor. */
import { t } from "@/i18n";
import { Button, FormControl, Icon, solidGlyph } from "@/native/stash";
import { React } from "@/ui/react";
import { addChaptersAt, parseChapterList } from "../chapters";
import { applyEdit } from "./actions";
import { pageIndexAt } from "./dom";
import { PagePreview } from "./preview";
import { type ChaptersInHand, useChaptersTab } from "./store";

const BULK_LIMIT = 64;

interface BulkRow {
  line: number;
  title: string;
  page: string;
}

/**
 * The bulk editor. The paste box rebuilds the table one way only, preserving page
 * numbers typed by line; edits in the table never rewrite the pasted text. Row
 * validity, the Create count and its disabled state come from the rows on render.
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
  const removeLabel = t("native.actions.delete");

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
        {overLimit ? (
          <div className="manga-reader-bulk-empty">
            {t("mangaTools.chapters.bulk.tooMany")}
          </div>
        ) : null}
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
