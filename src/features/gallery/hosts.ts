/**
 * Where this plugin's portal hosts are placed in Stash's pages.
 *
 * The details block, edit field block and bulk rows have no patchable parent
 * component, so each hangs off a `data-field` anchor with a cached host node
 * that gets reinserted if React moves or drops it. Callers find hosts through
 * `useHost` (ui/use-host.ts), after commit rather than during render.
 *
 * @packageDocumentation
 */
/**
 * Anchors for the two places a language field is inserted.
 *
 * Both are rows Stash itself tags with data-field, so the anchor survives
 * markup changes:
 *   - the gallery edit panel uses renderField, which tags the studio row
 *     `studio_id`
 *   - the bulk edit dialog uses BulkUpdateFormGroup, which tags it `studio`
 *
 * They are deliberately different strings, so the two lookups can never
 * match each other's row.
 */
export const EDIT_ANCHOR = '.form-group[data-field="studio_id"]';

/** The studio row inside a bulk dialog; see bulkAnchor for its form scope. */
export const BULK_ANCHOR = '[data-field="studio"]';

/**
 * What identifies a bulk dialog: the row `BulkUpdateFormGroup name="rating"` emits,
 * and which nothing else in Stash emits at all — the edit pages do not name a
 * rating row that way, and the gallery scrape dialog has no rating row.
 *
 * It identifies *a* bulk dialog rather than the galleries one; the route guard is
 * what makes it the galleries one, since this plugin draws nothing on the scene,
 * image or performer pages those other bulk dialogs belong to.
 */
const BULK_DIALOG_MARK = '[data-field="rating"]';

/** Class name of the detail row's mount point */
const DETAIL_HOST_CLASS = "manga-tools-detail-host";

/**
 * The mount point. Held at module scope so a React re-render that drops it
 * reuses the same node instead of creating a new one every render.
 */
let detailHost: HTMLElement | null = null;

/**
 * Finds (creating if needed) the mount point at the end of `.gallery-details`,
 * after "photographer" and before "details".
 *
 * @returns The mount point, or null when the details panel is absent.
 */
export function ensureDetailHost(): HTMLElement | null {
  const panel = document.querySelector(".gallery-details");
  if (!panel) {
    detailHost = null;
    return null;
  }

  if (!detailHost) {
    detailHost = document.createElement("div");
    detailHost.className = DETAIL_HOST_CLASS;
  }

  // A React re-render may push it earlier or drop it; keep it at the end.
  if (
    detailHost.parentNode !== panel ||
    panel.lastElementChild !== detailHost
  ) {
    panel.appendChild(detailHost);
  }

  return detailHost;
}

/** Class of the mount point in the gallery toolbar */
const TOOLBAR_HOST_CLASS = "manga-tools-toolbar-host";

/** As above, held at module scope so a re-render reuses the same node. */
let toolbarHost: HTMLElement | null = null;

/**
 * Finds the toolbar mount point directly after Stash's organized button.
 * Scoped to `.gallery-toolbar` so the bulk dialog's button cannot be matched.
 *
 * @returns The mount point, or null when the toolbar button is absent.
 */
export function ensureToolbarHost(): HTMLElement | null {
  if (toolbarHost && !toolbarHost.isConnected) toolbarHost = null;
  const button = document.querySelector(".gallery-toolbar .organized-button");

  // Stash may temporarily replace the button with a spinner while its own save
  // runs; keep the existing host rather than treating that as a missing toolbar.
  if (!button) return toolbarHost;

  const anchor = button.parentElement;
  if (!anchor?.parentNode) {
    toolbarHost = null;
    return null;
  }

  if (!toolbarHost) {
    toolbarHost = document.createElement("span");
    toolbarHost.className = TOOLBAR_HOST_CLASS;
  }

  // A React re-render may displace it; keep it directly after that span, which
  // puts it between the organized button and the operation menu.
  if (anchor.nextElementSibling !== toolbarHost) {
    anchor.parentNode.insertBefore(toolbarHost, anchor.nextElementSibling);
  }

  return toolbarHost;
}

/** Class name of the edit field's mount point */
const FIELD_HOST_CLASS = "manga-tools-field-host";

/**
 * The bulk dialog's studio row, scoped to the dialog's own form.
 *
 * The scrape dialog also has a `data-field="studio"` row, so a document-wide
 * query can match it. The rating row identifies a bulk dialog and leads
 * (`closest`) to that dialog's form; without it nothing is drawn.
 *
 * @returns The studio row inside the bulk dialog, or null when there is none.
 */
export function bulkAnchor(): Element | null {
  const form = document.querySelector(BULK_DIALOG_MARK)?.closest("form");
  return form ? form.querySelector(BULK_ANCHOR) : null;
}

/**
 * Whether a bulk dialog is on the page at all — the rating row is the mark of it.
 *
 * The one question the mount point cannot answer by itself: an anchor
 * that cannot be found means "there is no dialog here" (an ordinary page) as well
 * as "there is a dialog and I cannot place the rows in it" (a bug). Only the second
 * is worth a line, and this is what tells them apart.
 *
 * @returns Whether the bulk dialog's rating row is on the page.
 */
export function bulkDialogUp(): boolean {
  return !!document.querySelector(BULK_DIALOG_MARK);
}

/** As above, held at module scope so the same node is reused */
type FieldHostKey = "edit" | "bulk";
const fieldHosts: Record<FieldHostKey, HTMLElement | null> = {
  edit: null,
  bulk: null,
};

/**
 * Finds (creating if needed) the mount point right after `anchor`, a sibling
 * row so the label column lines up with the native fields. `key` keeps the
 * edit panel and bulk dialog hosts separate.
 */
function ensureHostAfter(
  anchor: Element | null,
  key: FieldHostKey
): HTMLElement | null {
  if (!anchor?.parentNode) {
    fieldHosts[key] = null;
    return null;
  }

  let host = fieldHosts[key];
  if (!host) {
    host = document.createElement("div");
    host.className = FIELD_HOST_CLASS;
    fieldHosts[key] = host;
  }

  // A React re-render may displace it; keep it directly after the studio row.
  // The reference node is nextElementSibling rather than nextSibling: it is
  // the same property the idempotency check above uses, and a stray whitespace
  // text node between the two does not change the position either way.
  if (
    host.parentNode !== anchor.parentNode ||
    anchor.nextElementSibling !== host
  ) {
    anchor.parentNode.insertBefore(host, anchor.nextElementSibling);
  }

  return host;
}

/**
 * The gallery edit panel's mount point
 *
 * @returns The mount point, or null when the edit anchor is absent.
 */
export function ensureFieldHost(): HTMLElement | null {
  return ensureHostAfter(document.querySelector(EDIT_ANCHOR), "edit");
}

/**
 * The bulk edit dialog's mount point (see BulkFieldsRow)
 *
 * @returns The mount point, or null when the bulk anchor is absent.
 */
export function ensureBulkFieldHost(): HTMLElement | null {
  return ensureHostAfter(bulkAnchor(), "bulk");
}
