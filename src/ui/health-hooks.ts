/**
 * React subscriptions to the startup health stores.
 *
 * @packageDocumentation
 */
import {
  type BackendHealth,
  getBackendHealth,
  subscribeBackendHealth,
} from "@/core/backend-health";
import {
  getStashVersionHealth,
  subscribeStashVersionHealth,
  type StashVersionHealth,
} from "@/core/stash-version-health";
import { React } from "./react";

function useHealth<T>(
  get: () => T,
  subscribe: (listener: () => void) => () => void
): T {
  return React.useSyncExternalStore(subscribe, get, get);
}

/**
 * Returns the current backend health and re-renders when it changes.
 *
 * @returns The current backend health record
 */
export function useBackendHealth(): BackendHealth {
  return useHealth(getBackendHealth, subscribeBackendHealth);
}

/**
 * Returns the current Stash version health and re-renders when it changes.
 *
 * @returns The current Stash version health record
 */
export function useStashVersionHealth(): StashVersionHealth {
  return useHealth(getStashVersionHealth, subscribeStashVersionHealth);
}
