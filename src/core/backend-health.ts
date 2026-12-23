/**
 * Whether the plugin's Python backend answered its startup probe.
 *
 * The plugin's features are paused until the probe says the interpreter is
 * available and meets the minimum version. `unknown` is the short startup window
 * before the probe answers.
 *
 * @packageDocumentation
 */

/** The states the Python backend probe can report. */
export type BackendStatus =
  | "unknown"
  | "ok"
  | "missing"
  | "unsupported"
  | "error";

/** What the startup probe knows about the Python backend. */
export interface BackendHealth {
  /** The probe result. */
  status: BackendStatus;
  /** The Python version the backend reported, when it could answer. */
  python?: string;
  /** The minimum Python version required by the plugin. */
  minimum?: string;
  /** The failure text when the probe could not run. */
  message?: string;
}

let health: BackendHealth = { status: "unknown" };
const listeners = new Set<() => void>();

/**
 * The latest backend health state.
 *
 * @returns The current health record
 */
export function getBackendHealth(): BackendHealth {
  return health;
}

/**
 * Whether the backend probe settled on a state that pauses plugin features.
 *
 * @param health - The backend health record
 * @returns True when the backend is settled and unusable
 */
export function isBackendPaused(health: BackendHealth): boolean {
  return health.status !== "ok" && health.status !== "unknown";
}

/**
 * Records a new backend health state and notifies subscribers.
 *
 * @param next - The new health record
 */
export function setBackendHealth(next: BackendHealth): void {
  health = next;
  listeners.forEach((listener) => {
    listener();
  });
}

/**
 * Subscribes to backend health changes.
 *
 * @param listener - Called after the health state changes
 * @returns A function that removes the subscription
 */
export function subscribeBackendHealth(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
