/**
 * The mark: whether a gallery is one now, and the writes that change it.
 *
 * Two things every surface asks for live here. One is whether a gallery carries the
 * mark *at this moment* — read out of the store rather than out of anything Stash
 * handed in, for the reasons isMarkedNow gives. Reading a stale answer is what makes
 * a switch flip back, so the toolbar, the details panel, the edit block and the bulk
 * dialog all ask this one question here.
 *
 * The other is the write path: writeQuietly takes a gallery, one of this plugin's
 * fields and the value it should carry, sends it, and refetches without waiting. It
 * is the only way a value reaches Stash from this half that is not Stash's own edit
 * form, and every surface that sets one goes through it.
 *
 * The open edit form is here too, and deliberately *published* rather than owned
 * (see setEditForm). Stash's edit form is the one place a mark can be set for a
 * gallery that is not manga yet, so the patch that sees *every* gallery's form is
 * what fills it — see the CustomFieldsInput patch in manage.tsx for why that cannot
 * be the edit block. What reads it back is editFormFor, and what reads it to decide
 * whether a question is safe to ask is editFormIsDirty.
 *
 * @packageDocumentation
 */
import { isManga, ownField, pickField, setField } from "./fields";
import {
  CHAPTER_FIELD_NAME,
  clearPendingChapter,
  emit,
  notePendingChapter,
  refreshAfterWrite,
  stashClient,
  store,
  storedIsManga,
  writeStoreOptimistically,
} from "./store";
import { gqlDoc } from "./plugin-api";
import {
  clearPreviousPendingFields,
  forgetFailedPendingFields,
  recordPendingFields,
} from "./pending-fields";
import type { CustomFieldsMap } from "./store";

/**
 * The edit form's custom-fields map and its setter, while the edit tab is open.
 *
 * Published by MangaFieldBlock, which is rendered inside that form and so has
 * both. Marking from the toolbar writes through this as well as to the server
 * (see `mark`), so the form's own copy of the map carries the mark and a later
 * Save — which sends the whole map back (`custom_fields: { full: … }`) — cannot
 * drop it. Cleared when the block unmounts: a setter left behind would write into
 * a form that is no longer there.
 */
let editForm: {
  /** The gallery the form is for — the form on screen is always the route's */
  galleryId: string;
  /** The form's current custom-fields map */
  values: CustomFieldsMap;
  /**
   * Updates the open edit form's custom-fields map.
   *
   * @param values - The new custom-fields map for the form
   */
  onChange: (values: CustomFieldsMap) => void;
} | null = null;

/**
 * The published form, if it is the one for this gallery.
 *
 * @param galleryId - The gallery whose open edit form is wanted
 * @returns The open edit form for that gallery, or null
 */
export function editFormFor(galleryId: string): typeof editForm {
  return editForm && editForm.galleryId === galleryId ? editForm : null;
}

/**
 * This plugin's own fields named in a quiet mutation's `custom_fields` input.
 *
 * `partial` and `remove` are what every caller uses. `full` is read key by key
 * rather than as a replacement: nothing writes it quietly today, and treating a
 * whole-map write as a merge would be wrong for a key the map left out. If one
 * ever appears, this is the place to give it replacement semantics.
 */
function quietFieldsOf(fields: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  const input = (fields || {}) as {
    partial?: Record<string, unknown>;
    full?: Record<string, unknown>;
    remove?: unknown;
  };
  const visit = (name: string, value: unknown) => {
    const key = ownField(name);
    if (key)
      result[key] = value === null || value === undefined ? "" : String(value);
  };

  if (input.partial && typeof input.partial === "object") {
    Object.keys(input.partial).forEach((name) => {
      visit(name, input.partial?.[name]);
    });
  }
  if (input.full && typeof input.full === "object") {
    Object.keys(input.full).forEach((name) => {
      visit(name, input.full?.[name]);
    });
  }
  if (Array.isArray(input.remove)) {
    input.remove.forEach((name) => {
      visit(String(name), "");
    });
  }
  return result;
}

/**
 * Records a quiet write until a form Save sends it or Stash's cache already has
 * it. Recorded even while a form is open: that form is told directly, but a
 * discarded form would otherwise lose the only record of the write.
 */
function rememberQuietly(galleryId: string, fields: unknown): void {
  recordPendingFields(galleryId, quietFieldsOf(fields));
}

/**
 * Drops the record of a quiet write that did not reach the server.
 *
 * Only the keys still holding what this write put there are removed, so a write
 * that failed does not take a later successful one with it.
 */
function forgetQuietly(galleryId: string, fields: unknown): void {
  const values = quietFieldsOf(fields);
  const previous = forgetFailedPendingFields(galleryId, values);

  const form = editFormFor(galleryId);
  if (!form || Object.keys(previous).length === 0) return;
  let next = form.values;
  let changed = false;
  Object.keys(previous).forEach((name) => {
    if (pickField(next, name) !== values[name]) return;
    next = setField(next, name, previous[name]);
    changed = true;
  });
  if (changed) form.onChange(next);
}

/**
 * Whether this gallery is manga, as far as anything on screen is concerned.
 *
 * Once the store has an answer it *is* the answer, and a gallery missing from it
 * is one the server does not consider manga (see storedIsManga, which is where
 * the question is actually settled). That is not the same thing as the store
 * having nothing to say yet, which is the only case the values Stash passed in are
 * for — and telling the two apart is what the store being null is for. Reading a
 * missing gallery as "no answer" was wrong in a way that showed: the values come
 * out of Apollo's cache, which both of this plugin's writes leave alone on
 * purpose, so on a gallery the cache still held as marked, taking the mark off
 * left the switch saying it was still on.
 *
 * The store is otherwise the one to trust because the plugin's own writes keep it
 * in step (see `mark` and `write`) *and* it is refreshed from the server.
 * Everything that asks the question — the toolbar switch, the details panel, the
 * edit block — asks it here.
 *
 * The edit form is not consulted, which is worth spelling out: the form holds a
 * mark only when this plugin put one there, and it does that together with the
 * write, so the two agree by construction. A form the reader edited cannot hold
 * one at all — the mark has no control in that form.
 *
 * @param galleryId - The gallery to ask about, or null/undefined when there is no single gallery
 * @param values - Custom-field values from Stash, used only before the store has an answer
 * @returns True when the gallery is marked as manga
 */
export function isMarkedNow(
  galleryId: string | null | undefined,
  values?: CustomFieldsMap
): boolean {
  // No id means this is not one gallery's page — the list's bulk dialog is the
  // case that matters — so there is nothing to look up and the values are all
  // there is to go on. Before the first answer, likewise.
  if (store === null || !galleryId) return isManga(values);
  return storedIsManga(galleryId);
}

/**
 * Whether Stash's edit form has changes that have not been saved.
 *
 * Read out of the DOM because that is the only place it shows. The panel's own
 * Save button is disabled while there is nothing to save — GalleryEditPanel
 * renders it with `disabled={!formik.dirty || …}` — and the panel exists only
 * while its tab is open, so no button means nothing to lose.
 *
 * @returns True when the open edit form has unsaved changes
 */
export function editFormIsDirty(): boolean {
  const save = document.querySelector(".edit-buttons-container .edit-button");
  return !!save && (save as HTMLButtonElement).disabled !== true;
}

/**
 * The mutation that marks a gallery.
 *
 * Its selection set is `id` and nothing else, which is the whole point: Apollo
 * writes what the mutation returns into the cache, so asking for no gallery
 * fields leaves the cached gallery exactly as it was — same object, same
 * custom_fields — and an edit form built from it does not reinitialise (see
 * refresh() for the same argument about the store's query).
 *
 * Stash's own `useGalleryUpdate` cannot be used here: its document asks for the
 * gallery, which is what we must not have.
 */
export const MARK_QUERY_TEXT = [
  "mutation MangaToolsSetFields($input: GalleryUpdateInput!) {",
  "  galleryUpdate(input: $input) {",
  "    id",
  "  }",
  "}",
].join("\n");

/**
 * The same, as a document — through `gql`, the way every other operation here is
 * built.
 *
 * Handing Apollo the raw text does not work: what `client.mutate` expects is a
 * `DocumentNode`, and a string that Apollo declines to parse comes back as a
 * rejected promise with nothing useful in it. The tests cannot see the
 * difference (their `gql` is a stub that answers with what it was given), which
 * is how this got as far as a release: it was written as a template string and
 * every assertion still passed.
 */
let markUpdate: unknown = null;

/**
 * Returns the cached GraphQL document for the mark field update.
 *
 * @returns The parsed mutation document, or null when it cannot be built
 */
export function getMarkUpdate(): unknown {
  if (markUpdate) return markUpdate;

  markUpdate = gqlDoc(MARK_QUERY_TEXT);
  return markUpdate;
}

/**
 * Writes fields, and leaves the page's cached gallery alone. See MARK_QUERY_TEXT.
 *
 * Rejects when there is nothing to write *with* — no document, or no client —
 * rather than resolving as though it had been sent. Both of the callers' paths
 * refresh, so the page comes out the same either way; what a rejection buys is
 * the line the caller logs, and without it this is the one failure of the pair
 * that leaves no trace at all: no request on the wire, nothing in the console,
 * and a click that looks exactly like a successful one. Apollo rejects for its
 * own reasons, so the callers already have that path — this only makes the two
 * failures this function can have take it too.
 */
function sendQuietly(
  galleryId: string,
  fields: Record<string, unknown>,
  beforeSend?: () => void
): Promise<unknown> {
  const mutation = getMarkUpdate();
  if (!mutation) {
    return Promise.reject(
      new Error("[mangaTools] no mutation document, the write was not sent")
    );
  }

  const client = stashClient();
  if (!client) {
    return Promise.reject(
      new Error("[mangaTools] no Apollo client, the write was not sent")
    );
  }

  beforeSend?.();
  return client.mutate({
    mutation,
    variables: { input: { id: galleryId, custom_fields: fields } },
  });
}

/**
 * Writes fields quietly and records them until a GalleryUpdate save carries
 * them or Stash's cache already has them.
 *
 * @param galleryId - Gallery whose custom fields change
 * @param fields - The `custom_fields` input sent with the mutation
 * @returns The mutation's promise
 */
export function writeQuietly(
  galleryId: string,
  fields: Record<string, unknown>
): Promise<unknown> {
  // Recorded before the request, not after: the reader can open the edit tab
  // while it is still in flight, and a form published in that window would be
  // built from the cache this write leaves alone. A rejection takes the record
  // back — the server never heard the write, so the form must not be handed it.
  const result = sendQuietly(galleryId, fields, () => {
    rememberQuietly(galleryId, fields);
  });

  // A side listener rather than a `catch` in the chain: the caller gets the
  // original promise, so its own failure handling runs on the same tick it did
  // before — the deferred refetch that follows a failed write is counted by
  // tests downstream, and one extra microtask is enough to move it into their
  // window.
  result.then(undefined, () => forgetQuietly(galleryId, fields));

  return result;
}

/**
 * Writes a gallery's chapters into this plugin's own field.
 *
 * The value arrives **already serialised**, and that is the point: the shape is the
 * reader half's — it owns the format, its version, and the tolerant parsing of it —
 * and this half's job is to put a string where the reader says. It is also what
 * keeps the dependency between the halves pointing one way; nothing here has to
 * know what a chapter is.
 *
 * The store is told first, so what is on screen follows the click rather than a
 * round trip that may yet fail, and the refresh either confirms it or puts it
 * right. Stash's edit form is deliberately not touched: its `onChange` is
 * Formik's setFieldValue, which marks the form dirty and shows the unsaved prompt
 * even though this write has already been saved. The form's Save sends the whole
 * map back, so the latest chapter value is merged into `GalleryUpdate` when that
 * save is sent (see `withLatestQuietFields` in store.ts).
 *
 * Rejects when nothing could be sent, and passes that on: the batch importer counts
 * a gallery it could not write and carries on with the rest.
 *
 * @param galleryId - Gallery whose chapters are written
 * @param json - The chapter list, already serialised in the reader's format
 * @returns A promise that resolves once the write settles
 */
export const writeChapters = (
  galleryId: string,
  json: string
): Promise<void> => {
  // Only when there is an entry to update: a gallery the store has never heard of
  // is one this half is not managing, and inventing an entry for it would be the
  // store saying it is marked.
  const current = store?.get(galleryId);
  const previous = current ? pickField(current, CHAPTER_FIELD_NAME) : undefined;
  const settleWrite = writeStoreOptimistically(
    galleryId,
    current ? setField(current, CHAPTER_FIELD_NAME, json) : undefined
  );
  if (current) notePendingChapter(galleryId, json, previous);

  emit();

  return sendQuietly(galleryId, {
    partial: { [CHAPTER_FIELD_NAME]: json },
  }).then(
    () => {
      settleWrite(true);
      clearPendingChapter(galleryId, json);
      refreshAfterWrite();
    },
    (e: unknown) => {
      clearPendingChapter(galleryId, json);
      settleWrite(false);
      console.error("[mangaTools] could not write this gallery's chapters:", e);
      refreshAfterWrite();
      throw e;
    }
  );
};

/**
 * Publishes the open edit form, or clears it with null.
 *
 * A setter rather than the binding itself, because the binding is read here and
 * written one module away: Stash's edit form is the only place a mark can be set on
 * a gallery that is not manga yet, so the CustomFieldsInput patch is what fills it,
 * and an imported binding cannot be assigned. Cleared when the form goes, so nothing
 * writes into a form that is no longer there.
 *
 * @param form - The open edit form, or null when it closes
 */
export function setEditForm(form: typeof editForm): void {
  if (form && editForm && editForm.galleryId !== form.galleryId) {
    clearPreviousPendingFields(editForm.galleryId);
  }
  editForm = form;
}
