/** Reading Stash's native form-row classes for the edit and bulk rows. */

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
export function readNativeFieldClasses(
  anchor: Element | null
): NativeFieldClasses | null {
  if (!anchor) return null;

  const label = anchor.querySelector("label");
  const control = label?.nextElementSibling;
  if (!label || !control) return null;

  return {
    group: anchor.className,
    label: label.className,
    control: control.className,
  };
}
