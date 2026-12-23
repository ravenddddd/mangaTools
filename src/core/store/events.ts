/**
 * The tools half's change signal.
 *
 * Every surface redraws off `emit()`: the store replaced by a fetch or a write
 * that has already changed what is on screen. A route change only redraws the
 * route-dependent subscribers via `emitRoute()`, because a location update is
 * not a store change and must not clear caches that depend on gallery data.
 * Keeping it in its own module lets the settings sync announce a change without
 * importing the gallery store.
 *
 * @packageDocumentation
 */
import { React } from "@/ui/react";
import { notifyStoreWatchers } from "./store-bridge";

/** Subscribers: re-render when the store or the route changes */
const listeners: Set<() => void> = new Set();

/** Redraws route-dependent surfaces without announcing a store change. */
export function emitRoute(): void {
  listeners.forEach((fn) => {
    fn();
  });
}

/** Notifies every store and route subscriber. */
export function emit(): void {
  emitRoute();
  notifyStoreWatchers();
}

/**
 * Subscribes to store and route changes.
 *
 * @param fn - Callback invoked after a change
 * @returns A function that removes the subscription
 */
export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * Subscribes to global state (data or route) and re-renders on change.
 *
 * @returns The current version counter, incremented on each change
 */
export function useGlobalVersion(): number {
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
