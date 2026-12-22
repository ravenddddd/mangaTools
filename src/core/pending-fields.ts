/**
 * Quiet-written fields that an edit form built from Stash's cache may not know.
 *
 * Quiet mutations ask only for the gallery id, so Apollo's cached Gallery keeps
 * its old custom_fields and an open form is not reinitialised. The form is built
 * from that cache, though, and its Save sends the whole map back. These records
 * bridge the gap: the form gets them when it opens, GalleryUpdate gets them when
 * it is sent, and they stay until that Save succeeds or the cache already holds
 * the same values.
 */
import { pickField, setField } from "./fields";

export type PendingFields = Record<string, string>;

const pendingFields = new Map<string, PendingFields>();

/** A copy of the pending values for this gallery, or null when there are none */
export function pendingFieldsFor(galleryId: string): PendingFields | null {
  const pending = pendingFields.get(galleryId);
  return pending ? { ...pending } : null;
}

/** Merges quiet-written values into the gallery's pending record */
export function recordPendingFields(
  galleryId: string,
  fields: PendingFields
): void {
  const current = pendingFields.get(galleryId);
  if (!current) {
    if (Object.keys(fields).length) pendingFields.set(galleryId, { ...fields });
    return;
  }

  let next: PendingFields | null = null;
  Object.keys(fields).forEach((name) => {
    if (current[name] !== fields[name]) {
      next = next || { ...current };
      next[name] = fields[name];
    }
  });
  if (next) pendingFields.set(galleryId, next);
}

/** Drops the named pending fields for this gallery */
export function forgetPendingFields(
  galleryId: string,
  names: readonly string[]
): void {
  const pending = pendingFields.get(galleryId);
  if (!pending || !names.some((name) => pending[name] !== undefined)) return;

  const next = { ...pending };
  names.forEach((name) => {
    delete next[name];
  });
  if (Object.keys(next).length) pendingFields.set(galleryId, next);
  else pendingFields.delete(galleryId);
}

function forgetMatching(
  galleryId: string,
  matches: (name: string, value: string) => boolean
): void {
  const pending = pendingFields.get(galleryId);
  if (!pending) return;
  const names = Object.keys(pending).filter((name) =>
    matches(name, pending[name])
  );
  if (names.length) forgetPendingFields(galleryId, names);
}

/** Drops only the named fields still holding the values a failed write sent */
export function forgetPendingValues(
  galleryId: string,
  fields: PendingFields
): void {
  forgetMatching(galleryId, (name, value) => fields[name] === value);
}

/**
 * Drops fields a saved GalleryUpdate has carried: their values are now in the
 * server and in Apollo's cache. A quiet write that arrived while the save was
 * in flight has a different value and stays pending.
 */
export function settlePendingFields(galleryId: string, full: unknown): void {
  forgetMatching(galleryId, (name, value) => pickField(full, name) === value);
}

/** Applies pending values and any extra overrides, returning a new map if changed */
export function applyPendingFields<T>(
  galleryId: string,
  values: T,
  extra?: PendingFields
): { values: T; changed: boolean } {
  const pending = pendingFields.get(galleryId);
  const overrides: PendingFields = { ...(pending ?? {}), ...(extra ?? {}) };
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

/** Clears the whole record (tests only) */
export function resetPendingFields(): void {
  pendingFields.clear();
}
