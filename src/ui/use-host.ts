/**
 * A mount point in Stash's DOM, ensured after React has committed the page.
 *
 * The lookup and placement are external DOM work, so they belong in a layout
 * effect rather than in render. The returned node is held in state: when the
 * ensure function first creates the host, or replaces it after Stash rebuilt the
 * surrounding markup, the state update asks React to portal into the new node.
 * When the node is unchanged no update is scheduled; the effect still re-runs on
 * every render so a moved host is put back where it belongs.
 *
 * @packageDocumentation
 */
import { React } from "./react";

/**
 * Ensures a DOM mount host after React commits.
 *
 * @param ensure - Locates or creates the host element; returns the element or null when unavailable
 * @param active - Whether the host should be mounted
 * @returns The host element, or null while unavailable
 */
export function useHost(
  ensure: () => HTMLElement | null,
  active = true
): HTMLElement | null {
  const [host, setHost] = React.useState<HTMLElement | null>(null);

  React.useLayoutEffect(() => {
    const next = active ? ensure() : null;
    setHost((current) => (current === next ? current : next));
  });

  return host;
}
