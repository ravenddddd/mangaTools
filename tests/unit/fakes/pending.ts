/** Reads the pending quiet-write values recorded for a gallery. */
import { OWN_FIELD_NAMES } from "../../../src/core/fields";
import { applyPendingFields } from "../../../src/core/fields/pending-fields";

const ABSENT = "\u0000absent";

/**
 * The pending quiet-write values for one gallery, keyed by field name.
 *
 * Clears are reported as empty values, so no pending record and a pending clear
 * are distinguishable.
 *
 * @param galleryId - Gallery whose pending values are read
 * @returns The pending field map, empty when nothing is pending
 */
export function pendingValuesOf(galleryId: string): Record<string, string> {
  const base = Object.fromEntries(
    OWN_FIELD_NAMES.map((name) => [name, ABSENT])
  ) as Record<string, string>;
  const applied = applyPendingFields(galleryId, base).values;
  const out: Record<string, string> = {};
  for (const name of OWN_FIELD_NAMES) {
    const value = applied[name] ?? "";
    if (value !== ABSENT) out[name] = value;
  }
  return out;
}
