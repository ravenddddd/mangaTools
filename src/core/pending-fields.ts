/**
 * Quiet-written fields that an edit form built from Stash's cache may not know.
 *
 * Quiet mutations ask only for the gallery id, so Apollo's cached Gallery keeps
 * its old custom_fields and an open form is not reinitialised. The form is built
 * from that cache, though, and its Save sends the whole map back. These records
 * bridge the gap: the form gets them when it opens, GalleryUpdate gets them when
 * it is sent, and they stay until that Save succeeds or the cache already holds
 * the same values.
 *
 * @packageDocumentation
 */
import { pickField, setField } from "./fields";

/** Quiet-written field values keyed by canonical field name. */
export type PendingFields = Record<string, string>;

interface PendingEntry {
  pending: PendingFields;
  /** Form values before pending fields were replayed, for rollback */
  previous: PendingFields;
}

const entries = new Map<string, PendingEntry>();

/**
 * A copy of the pending values for this gallery.
 *
 * @param galleryId - Gallery whose pending values are read
 * @returns The pending map, or null when there are none
 */
export function pendingFieldsFor(galleryId: string): PendingFields | null {
  const entry = entries.get(galleryId);
  return entry && Object.keys(entry.pending).length
    ? { ...entry.pending }
    : null;
}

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
  const entry = entries.get(galleryId);
  if (!entry) {
    if (Object.keys(fields).length) {
      entries.set(galleryId, {
        pending: { ...fields },
        previous: {},
      });
    }
    return;
  }

  Object.keys(fields).forEach((name) => {
    if (entry.pending[name] !== fields[name])
      entry.pending[name] = fields[name];
  });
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
  const entry = entries.get(galleryId);
  if (!entry || !names.some((name) => entry.pending[name] !== undefined)) {
    return;
  }

  names.forEach((name) => {
    delete entry.pending[name];
    delete entry.previous[name];
  });
  if (!Object.keys(entry.pending).length) entries.delete(galleryId);
}

/**
 * Drops failed pending fields and returns the values their form held before
 * replay, so the open form can be restored.
 *
 * @param galleryId - Gallery whose record changes
 * @param fields - Canonical field names and values the failed write sent
 * @returns Previous form values for fields that had been replayed
 */
export function forgetFailedPendingFields(
  galleryId: string,
  fields: PendingFields
): PendingFields {
  const entry = entries.get(galleryId);
  if (!entry) return {};

  const previous: PendingFields = {};
  Object.keys(fields).forEach((name) => {
    if (entry.pending[name] !== fields[name]) return;
    if (entry.previous[name] !== undefined) {
      previous[name] = entry.previous[name];
      delete entry.previous[name];
    }
    delete entry.pending[name];
  });
  if (!Object.keys(entry.pending).length) entries.delete(galleryId);
  return previous;
}

function forgetMatching(
  galleryId: string,
  matches: (name: string, value: string) => boolean
): void {
  const entry = entries.get(galleryId);
  if (!entry) return;
  const names = Object.keys(entry.pending).filter((name) =>
    matches(name, entry.pending[name])
  );
  if (names.length) forgetPendingFields(galleryId, names);
}

/**
 * Drops fields a saved GalleryUpdate has carried: their values are now in the
 * server and in Apollo's cache. A quiet write that arrived while the save was
 * in flight has a different value and stays pending.
 *
 * @param galleryId - Gallery whose record changes
 * @param full - Full custom-fields map from the save
 */
export function settlePendingFields(galleryId: string, full: unknown): void {
  forgetMatching(galleryId, (name, value) => pickField(full, name) === value);
}

/**
 * Drops recorded form rollback values for one gallery.
 *
 * @param galleryId - Gallery whose rollback values are dropped
 */
export function clearPreviousPendingFields(galleryId: string): void {
  const entry = entries.get(galleryId);
  if (entry) entry.previous = {};
}

/**
 * Applies pending values and any extra overrides.
 *
 * @param galleryId - Gallery whose record is read
 * @param values - Current form or gallery values
 * @param extra - Additional overrides ahead of pending values
 * @param rememberPrevious - Record prior values for failed-write rollback
 * @typeParam T - Type of the form or gallery values being updated
 * @returns The updated values and whether anything changed
 */
export function applyPendingFields<T>(
  galleryId: string,
  values: T,
  extra?: PendingFields,
  rememberPrevious = false
): {
  /** The values after pending and extra overrides were applied */
  values: T;
  /** Whether any value differed from the input */
  changed: boolean;
} {
  let entry = entries.get(galleryId);
  const overrides: PendingFields = {
    ...(entry?.pending ?? {}),
    ...(extra ?? {}),
  };
  const names = Object.keys(overrides);
  if (!names.length) return { values, changed: false };

  let next = values;
  let changed = false;
  names.forEach((name) => {
    if (pickField(next, name) !== overrides[name]) {
      if (rememberPrevious) {
        if (!entry) {
          entry = { pending: {}, previous: {} };
          entries.set(galleryId, entry);
        }
        if (entry.previous[name] === undefined) {
          entry.previous[name] = pickField(values, name);
        }
      }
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
