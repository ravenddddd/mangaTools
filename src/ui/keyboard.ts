/**
 * Keyboard focus helpers for the plugin's editable controls.
 *
 * @packageDocumentation
 */
/**
 * Whether a key event belongs to a focused editable control.
 *
 * @param target - The focused element, or null when focus is on the document.
 * @returns Whether the target is an editable control that owns the key
 */
export function keysBelongTo(target: HTMLElement | null): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;

  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag !== "INPUT") return false;

  const type = ((target as HTMLInputElement).type || "text").toLowerCase();
  return (
    [
      "date",
      "datetime-local",
      "email",
      "month",
      "number",
      "password",
      "range",
      "search",
      "tel",
      "text",
      "time",
      "url",
      "week",
    ].indexOf(type) !== -1
  );
}
