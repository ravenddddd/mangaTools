/**
 * Quiet-written fields that an edit form built from Stash's cache may not know.
 *
 * Quiet mutations ask only for the gallery id, so Apollo's cached Gallery keeps
 * its old custom_fields and an open form is not reinitialised. The form is built
 * from that cache, though, and its Save sends the whole map back. These records
 * bridge the gap without touching Formik: the manga block reads them as a
 * display overlay, GalleryUpdate gets them when it is sent, and they stay until
 * that Save succeeds or the cache already holds the same values.
 *
 * @packageDocumentation
 */
import { pickField, setField } from "./registry";

/** Quiet-written field values keyed by canonical field name. */
export type PendingFields = Record<string, string>;

const entries = new Map<string, PendingFields>();

/**
 * Merges quiet-written values into the gallery's pending record.
 *
 * @param galleryId - Gallery whose record changes
 * @param fields - Canonical field names and values written quietly
 */
export function recordPendingFields(
  galleryId: string,
  fields: PendingFields
): void {
  const pending = entries.get(galleryId);
  if (!pending) {
    if (Object.keys(fields).length) entries.set(galleryId, { ...fields });
    return;
  }

  Object.assign(pending, fields);
}

/**
 * Drops the named pending fields for this gallery.
 *
 * @param galleryId - Gallery whose record changes
 * @param names - Canonical field names to forget
 */
export function forgetPendingFields(
  galleryId: string,
  names: readonly string[]
): void {
  const pending = entries.get(galleryId);
  if (!pending) return;

  names.forEach((name) => {
    delete pending[name];
  });
  if (!Object.keys(pending).length) entries.delete(galleryId);
}

/**
 * Drops failed pending fields whose recorded value still matches the failed
 * write, so a later successful write is left alone.
 *
 * @param galleryId - Gallery whose record changes
 * @param fields - Canonical field names and values the failed write sent
 */
export function forgetFailedPendingFields(
  galleryId: string,
  fields: PendingFields
): void {
  forgetMatching(galleryId, (name, value) => fields[name] === value);
}

function forgetMatching(
  galleryId: string,
  matches: (name: string, value: string) => boolean
): void {
  const pending = entries.get(galleryId);
  if (!pending) return;
  const names = Object.keys(pending).filter((name) =>
    matches(name, pending[name])
  );
  if (names.length) forgetPendingFields(galleryId, names);
}

/**
 * Drops pending fields whose values the given map already carries: a saved
 * GalleryUpdate has put them on the server and in Apollo's cache, or a form's
 * cache already has them. A quiet write that arrived while the save was in
 * flight has a different value and stays pending.
 *
 * @param galleryId - Gallery whose record changes
 * @param full - Full custom-fields map to compare against
 */
export function settlePendingFields(galleryId: string, full: unknown): void {
  forgetMatching(galleryId, (name, value) => pickField(full, name) === value);
}

/**
 * Applies pending values and any extra overrides.
 *
 * @param galleryId - Gallery whose record is read
 * @param values - Current form or gallery values
 * @param extra - Additional overrides ahead of pending values
 * @typeParam T - Type of the form or gallery values being updated
 * @returns The updated values and whether anything changed
 */
export function applyPendingFields<T>(
  galleryId: string,
  values: T,
  extra?: PendingFields
): {
  /** The values after pending and extra overrides were applied */
  values: T;
  /** Whether any value differed from the input */
  changed: boolean;
} {
  const held = entries.get(galleryId);
  if (!held && (!extra || Object.keys(extra).length === 0)) {
    return { values, changed: false };
  }
  const overrides: PendingFields = {
    ...(held ?? {}),
    ...(extra ?? {}),
  };
  const names = Object.keys(overrides);
  if (!names.length) return { values, changed: false };

  let next = values;
  let changed = false;
  names.forEach((name) => {
    if (pickField(next, name) !== overrides[name]) {
      next = setField(next, name, overrides[name]) as unknown as T;
      changed = true;
    }
  });
  return { values: next, changed };
}

/** Clears the whole record (tests only). */
export function resetPendingFields(): void {
  entries.clear();
}
