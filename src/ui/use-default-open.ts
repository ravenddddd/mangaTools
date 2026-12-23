/**
 * A disclosure's open state, following its default until the reader toggles it.
 *
 * @packageDocumentation
 */
import { React } from "./react";

/**
 * Tracks a disclosure's open state, following its default until toggled.
 *
 * @param defaultOpen - The open state to show until the reader toggles it
 * @returns The current open state and a toggle callback
 */
export function useDefaultOpen(defaultOpen: boolean): [boolean, () => void] {
  const [override, setOverride] = React.useState<boolean | null>(null);
  const open = override ?? defaultOpen;
  return [open, () => setOverride((current) => !(current ?? defaultOpen))];
}
