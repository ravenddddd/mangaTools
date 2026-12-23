/**
 * The Python backend health as a value React re-renders on.
 *
 * @packageDocumentation
 */
import {
  getBackendHealth,
  subscribeBackendHealth,
} from "@/core/backend-health";
import { React } from "./react";

/**
 * Returns the current backend health and re-renders when it changes.
 *
 * @returns The current backend health record
 */
export function useBackendHealth() {
  return React.useSyncExternalStore(
    subscribeBackendHealth,
    getBackendHealth,
    getBackendHealth
  );
}
