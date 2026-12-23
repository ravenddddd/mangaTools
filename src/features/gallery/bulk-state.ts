/** Mutable state shared by the bulk rows and the Apollo link that sends them. */
export type BulkValuePending =
  | { kind: "set"; value: string }
  | { kind: "remove" };

const EMPTY_PENDING = {
  language: null as BulkValuePending | null,
  censorship: null as BulkValuePending | null,
  group: null as BulkValuePending | null,
  manga: null as "mark" | "unmark" | null,
  original: null as "raw" | "notRaw" | null,
  groupBeforeRaw: null as { pending: BulkValuePending | null } | null,
};

/** Mutable pending state shared by the bulk dialog and write link. */
export const bulkState = {
  ...EMPTY_PENDING,
  selectedIds: [] as string[],
  linkInstalled: false,
  applying: false,
};

let revision = 0;
const listeners = new Set<() => void>();

/** Notifies only the bulk dialog's own rows of a local change. */
export function notifyBulk(): void {
  revision += 1;
  listeners.forEach((listener) => {
    listener();
  });
}

/** Subscribes to pending bulk state changes; returns the undo. */
export function subscribeBulk(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Returns the current bulk-state revision number. */
export function bulkRevision(): number {
  return revision;
}

/** Clears every pending bulk field change, leaving selection and link state. */
export function resetBulkPending(): void {
  Object.assign(bulkState, EMPTY_PENDING);
}

/** Whether the language, censorship, group and original rows apply. */
export function bulkFieldsActive(aggregate: "all" | "none" | "mixed"): boolean {
  return (
    bulkState.manga === "mark" ||
    (bulkState.manga === null && aggregate === "all")
  );
}
