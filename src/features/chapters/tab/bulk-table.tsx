/**
 * The chapter table shared by the bulk create and bulk edit editors.
 *
 * @packageDocumentation
 */
import { t } from "@/i18n";
import { Button, FormControl, Icon, solidGlyph } from "@/native/stash";
import { React } from "@/ui/react";
import { Tip } from "@/ui/tip";
import { PagePreview } from "./preview";
import type { ChaptersInHand } from "./store";

/** The fields every bulk table row supplies. */
export interface BulkTableRow {
  /** Current title input value. */
  title: string;
  /** Current typed page number. */
  page: string;
}

/** Props for the shared bulk chapter table. */
export interface BulkTableProps<Row extends BulkTableRow> {
  /** Gallery whose pages the previews open. */
  gallery: ChaptersInHand;
  /** Rows to draw, in display order. */
  rows: Row[];
  /** Validation message ids aligned with `rows`. */
  issues: string[];
  /** Disables inputs and actions during a write. */
  busy: boolean;
  /** Hides the whole table when there are no rows. */
  hidden?: boolean;
  /**
   * Stable identity for a row.
   *
   * @param row - The row being keyed
   * @returns Its key
   */
  rowKey: (row: Row) => number;
  /**
   * Whether a row is an empty trailing row with no status or actions.
   *
   * @param row - The row being checked
   * @returns True for a blank placeholder row
   */
  isBlank?: (row: Row) => boolean;
  /**
   * Updates a row's title.
   *
   * @param row - The row being edited
   * @param value - The new title text
   */
  onTitle: (row: Row, value: string) => void;
  /**
   * Updates a row's page number.
   *
   * @param row - The row being edited
   * @param value - The new page text
   */
  onPage: (row: Row, value: string) => void;
  /** Reorders rows after a page input is blurred or Enter is pressed. */
  onPlace: () => void;
  /**
   * Removes a row from the table.
   *
   * @param row - The row to remove
   */
  onRemove: (row: Row) => void;
}

/**
 * Draws the bulk chapter rows, validity icons, inputs, previews and actions.
 *
 * @param props - The rows, their validation issues, and row callbacks
 * @returns The bulk table element
 */
export function BulkTable<Row extends BulkTableRow>(
  props: BulkTableProps<Row>
): React.ReactElement {
  const okIcon = solidGlyph("faCheck");
  const badIcon = solidGlyph("faTimes");
  const trashIcon = solidGlyph("faTrash");
  const removeLabel = t("native.actions.delete");

  return (
    <table className="manga-reader-bulk-table" hidden={props.hidden}>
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
        {props.rows.map((row, index) => {
          const blank = props.isBlank?.(row) ?? false;
          const issue = blank ? "" : props.issues[index] || "";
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
            <tr key={props.rowKey(row)}>
              <td className="manga-reader-bulk-valid">
                {blank ? null : issue ? <Tip label={why}>{mark}</Tip> : mark}
              </td>
              <td>
                <FormControl
                  type="text"
                  className="text-input"
                  value={row.title}
                  disabled={props.busy}
                  onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                    props.onTitle(row, event.currentTarget.value)
                  }
                />
              </td>
              <td className="manga-reader-bulk-page">
                <FormControl
                  type="number"
                  className="text-input"
                  value={row.page}
                  disabled={props.busy}
                  onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                    props.onPage(row, event.currentTarget.value)
                  }
                  onBlur={props.onPlace}
                  onKeyDown={(event: React.KeyboardEvent) => {
                    if (event.key === "Enter") props.onPlace();
                  }}
                />
              </td>
              <td className="manga-reader-bulk-acts">
                {blank ? null : (
                  <>
                    <PagePreview gallery={props.gallery} value={row.page} />
                    <Tip label={removeLabel}>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        aria-label={removeLabel}
                        disabled={props.busy}
                        onClick={() => props.onRemove(row)}
                      >
                        {trashIcon ? <Icon icon={trashIcon} /> : null}
                      </Button>
                    </Tip>
                  </>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
