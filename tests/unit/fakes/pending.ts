/** Reads the pending quiet-write values recorded for a gallery. */
import { applyPendingFields } from "../../../src/core/pending-fields";

/**
 * The pending quiet-write values for one gallery, keyed by field name.
 *
 * @param galleryId - Gallery whose pending values are read
 * @returns The pending field map, empty when nothing is pending
 */
export function pendingValuesOf(galleryId: string): Record<string, string> {
  return applyPendingFields<Record<string, string>>(galleryId, {}).values;
}
