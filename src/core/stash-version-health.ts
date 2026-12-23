/**
 * Whether the Stash server version supports this plugin.
 *
 * The plugin's features are paused until the startup probe confirms the server
 * meets the minimum version. `unknown` is the short startup window before the
 * version query answers.
 *
 * @packageDocumentation
 */
import { createHealthStore } from "./health-store";

/** What the startup probe knows about the Stash server version. */
export type StashVersionHealth =
  | {
      /** The probe is still running. */
      status: "unknown";
    }
  | {
      /** The server meets the minimum version. */
      status: "ok";
      /** The Stash version the server reported. */
      version: string;
    }
  | {
      /** The server is older than the minimum version. */
      status: "unsupported";
      /** The Stash version the server reported. */
      version: string;
    }
  | {
      /** The version query failed. */
      status: "error";
      /** The failure text. */
      message: string;
    };

const store = createHealthStore<StashVersionHealth>({ status: "unknown" });

/**
 * The latest Stash version health state.
 *
 * @returns The current health record
 */
export function getStashVersionHealth(): StashVersionHealth {
  return store.get();
}

/**
 * Whether the Stash version probe settled on a state that pauses plugin
 * features.
 *
 * @param health - The Stash version health record
 * @returns True when the probe is settled and the version is unusable
 */
export function isStashVersionPaused(health: StashVersionHealth): boolean {
  return health.status !== "ok" && health.status !== "unknown";
}

/**
 * Records a new Stash version health state and notifies subscribers.
 *
 * @param next - The new health record
 */
export function setStashVersionHealth(next: StashVersionHealth): void {
  store.set(next);
}

/**
 * Subscribes to Stash version health changes.
 *
 * @param listener - Called after the health state changes
 * @returns A function that removes the subscription
 */
export function subscribeStashVersionHealth(listener: () => void): () => void {
  return store.subscribe(listener);
}
