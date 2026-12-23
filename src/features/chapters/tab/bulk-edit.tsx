/**
 * The Chapters tab's bulk editor for existing chapters.
 *
 * @packageDocumentation
 */
import { t } from "@/i18n";
import { Button } from "@/native/stash";
import { React } from "@/ui/react";
import { type ChapterEdit, editChaptersAt } from "../chapters";
import { applyEdit } from "./actions";
import { duplicatesOf, orderedByPage, pageIndexAt, pageIssue } from "./dom";
import { BulkTable } from "./bulk-table";
import { type ChaptersInHand, useChaptersTab } from "./store";

interface EditRow {
  id: number;
  fromPageId: string | null;
  initialTitle: string;
  initialPageIndex: number;
  title: string;
  page: string;
}

function isBlankRow(row: EditRow): boolean {
  return (
    row.fromPageId === null && row.title.trim() === "" && row.page.trim() === ""
  );
}

/**
 * Edits existing chapters in place, with an empty trailing row for new ones.
 *
 * @param props - Gallery whose chapters are being edited
 * @returns The bulk edit form
 */
export function BulkEditEditor(props: { gallery: ChaptersInHand }) {
  const { gallery } = props;
  const busy = useChaptersTab((state) => state.busy);
  const nextId = React.useRef(0);

  const makeBlank = (): EditRow => ({
    id: nextId.current++,
    fromPageId: null,
    initialTitle: "",
    initialPageIndex: -1,
    title: "",
    page: "",
  });

  const [rows, setRows] = React.useState<EditRow[]>(() => [
    ...gallery.chapters.map((chapter) => {
      const page = String(chapter.at + 1);
      return {
        id: nextId.current++,
        fromPageId: gallery.pages[chapter.at]?.id ?? null,
        initialTitle: chapter.title,
        initialPageIndex: chapter.at,
        title: chapter.title,
        page,
      };
    }),
    makeBlank(),
  ]);

  const normalizeRows = (list: EditRow[]): EditRow[] => {
    const active = list.filter((row) => !isBlankRow(row));
    const blank = list.find(isBlankRow) ?? makeBlank();
    return [...active, blank];
  };

  const updateRow = (
    id: number,
    patch: Partial<Pick<EditRow, "title" | "page">>
  ): void => {
    setRows((list) =>
      normalizeRows(
        list.map((row) => (row.id === id ? { ...row, ...patch } : row))
      )
    );
  };

  const place = (): void => {
    setRows((list) => {
      const next = normalizeRows(orderedByPage(list));
      const same =
        next.length === list.length &&
        next.every((row, at) => row === list[at]);
      return same ? list : next;
    });
  };

  const removeRow = (id: number): void => {
    setRows((list) => normalizeRows(list.filter((row) => row.id !== id)));
  };

  const trimmedPages = rows.map((row) => row.page.trim());
  const pageIndexes = trimmedPages.map((page) => pageIndexAt(page, gallery));
  const duplicates = duplicatesOf(pageIndexes);
  const issues = rows.map((row, index) =>
    isBlankRow(row)
      ? ""
      : pageIssue(trimmedPages[index], pageIndexes[index], duplicates)
  );
  const active = rows.filter((row) => !isBlankRow(row));
  const invalid = issues.some(Boolean);
  let keptExisting = 0;
  let hasNew = false;
  let changedExisting = false;
  rows.forEach((row, index) => {
    if (isBlankRow(row)) return;
    if (row.fromPageId === null) {
      hasNew = true;
      return;
    }
    keptExisting++;
    if (
      row.title !== row.initialTitle ||
      pageIndexes[index] !== row.initialPageIndex
    ) {
      changedExisting = true;
    }
  });
  const dirty =
    hasNew || keptExisting !== gallery.chapters.length || changedExisting;
  const canSave = !busy && dirty && !invalid;

  const save = (): void => {
    if (!canSave) return;
    const order = gallery.pages.map((page) => page.id);
    const entries: ChapterEdit[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (isBlankRow(row)) continue;
      entries.push({
        fromPageId: row.fromPageId,
        startPageId: order[pageIndexes[i]],
        title: row.title.trim(),
      });
    }
    const next = editChaptersAt(gallery.baseChapters, order, entries);
    if (!next) {
      console.error(
        "[mangaReader] those chapter edits could not be applied, so nothing was written"
      );
      return;
    }
    applyEdit(gallery, next);
  };

  return (
    <form noValidate onSubmit={(event) => event.preventDefault()}>
      <div className="form-container">
        <BulkTable
          gallery={gallery}
          rows={rows}
          issues={issues}
          busy={busy}
          rowKey={(row) => row.id}
          isBlank={isBlankRow}
          onTitle={(row, value) => updateRow(row.id, { title: value })}
          onPage={(row, value) => updateRow(row.id, { page: value })}
          onPlace={place}
          onRemove={(row) => removeRow(row.id)}
        />
      </div>

      <div className="buttons-container mt-3">
        <div className="d-flex">
          <Button
            type="button"
            id="manga-reader-bulk-edit-save"
            variant={active.length === 0 ? "danger" : "primary"}
            disabled={!canSave}
            onClick={save}
          >
            {active.length === 0
              ? t("mangaTools.chapters.bulkEdit.clear")
              : t("mangaTools.chapters.bulkEdit.save", { n: active.length })}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="ml-2"
            disabled={busy}
            onClick={() => useChaptersTab.getState().setBulk(null)}
          >
            {t("native.actions.cancel")}
          </Button>
        </div>
      </div>
    </form>
  );
}
