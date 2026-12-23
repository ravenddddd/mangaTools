/**
 * Copied from Stash, ui/v2.5/src/utils/keyboard.ts
 * Revision: 75b77a43143949991b9298c8727a349e92339368 (2026-12-13)
 * Licence: AGPL-3.0.
 *
 * Adaptations: the event is structural — the copied components type their
 * handlers plainly rather than through React's event namespace.
 *
 * @packageDocumentation
 */
/**
 * Handles one keyboard event by key.
 *
 * @param event - Keyboard event carrying the key name
 */
type KeyboardClickHandler = (event: { key: string }) => void;

/**
 * Returns a keyboard handler that runs onClick for Enter or Space.
 *
 * @param onClick - The action to run on Enter or Space
 * @returns A handler for keyboard events
 */
export function keyboardClickHandler(
  onClick: () => void
): KeyboardClickHandler {
  return (event: { key: string }): void => {
    if (event.key === "Enter" || event.key === " ") {
      onClick();
    }
  };
}
