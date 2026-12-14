/**
 * The tools half's change signal.
 *
 * Every surface redraws off `emit()`: the store replaced by a fetch, a write
 * that has already changed what is on screen, or a route change. Keeping it in
 * its own module lets the settings sync announce a change without importing the
 * gallery store.
 */
import { requirePluginApi } from "./plugin-api";
import { notifyStoreWatchers } from "./store-bridge";

/** Subscribers: re-render when the store or the route changes */
const listeners: Set<() => void> = new Set();

export function emit(): void {
  listeners.forEach((fn) => {
    fn();
  });
  notifyStoreWatchers();
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Subscribes to global state (data or route) and re-renders on change. */
export function useGlobalVersion(): number {
  const React = requirePluginApi().React;
  const state = React.useState(0);
  const version = state[0];
  const setVersion = state[1];

  React.useEffect(
    () =>
      subscribe(() => {
        setVersion((v) => v + 1);
      }),
    []
  );

  return version;
}
