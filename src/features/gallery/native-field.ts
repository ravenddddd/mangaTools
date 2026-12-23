/**
 * Reading Stash's native form-row classes for the edit and bulk rows.
 *
 * @packageDocumentation
 */

type NativeFieldClasses = {
  group: string;
  label: string;
  control: string;
};

/**
 * Copies the label/control classes from Stash's own studio field row.
 *
 * Column widths differ between Stash versions, so mirroring the row already on
 * screen keeps this plugin's rows aligned without hard-coding breakpoints.
 */
const cache = new WeakMap<
  Element,
  { group: string; classes: NativeFieldClasses | null }
>();

/** Reads and caches Stash form-row classes around an anchor element.
 *
 * @param anchor - Stash's own form-group element to read the row from.
 * @returns The cached row classes, or null when the anchor or its row is missing.
 */
export function readNativeFieldClasses(
  anchor: Element | null
): NativeFieldClasses | null {
  if (!anchor) return null;
  const cached = cache.get(anchor);
  if (cached && cached.group === anchor.className) return cached.classes;

  const label = anchor.querySelector("label");
  const control = label?.nextElementSibling;
  const classes =
    label && control
      ? {
          group: anchor.className,
          label: label.className,
          control: control.className,
        }
      : null;
  cache.set(anchor, { group: anchor.className, classes });
  return classes;
}
