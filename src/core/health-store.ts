/**
 * A tiny external store for a health record, read by React through
 * `useSyncExternalStore`.
 *
 * @packageDocumentation
 */

/** A health record and the listeners subscribed to it. */
export interface HealthStore<T> {
  /**
   * The current record.
   *
   * @returns The latest health record
   */
  get(): T;
  /**
   * Replaces the record and notifies every subscriber.
   *
   * @param next - The new health record
   */
  set(next: T): void;
  /**
   * Subscribes to health changes.
   *
   * @param listener - Called after the record changes
   * @returns A function that removes the subscription
   */
  subscribe(listener: () => void): () => void;
}

/**
 * Creates an external store for a health record.
 *
 * @param initial - The record before the first update
 * @returns The store
 */
export function createHealthStore<T>(initial: T): HealthStore<T> {
  let health = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => health,
    set: (next) => {
      health = next;
      listeners.forEach((listener) => {
        listener();
      });
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
