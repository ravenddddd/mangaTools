/**
 * Mutable state shared by the bulk dialog, its rows and the write link.
 *
 * @packageDocumentation
 */
/**
 * Mutable state shared by the bulk rows and the Apollo link that sends them.
 */
export type BulkValuePending =
  | {
      /** Sets the field to the given value. */
      kind: "set";
      /** The value to write into the field. */
      value: string;
    }
  | {
      /** Removes the field's value. */
      kind: "remove";
    };

const EMPTY_PENDING = {
  /** Pending language change, or null when none. */
  language: null as BulkValuePending | null,
  /** Pending censorship change, or null when none. */
  censorship: null as BulkValuePending | null,
  /** Pending translation group change, or null when none. */
  group: null as BulkValuePending | null,
  /** Pending manga mark change, or null when none. */
  manga: null as "mark" | "unmark" | null,
  /** Pending original-text change, or null when none. */
  original: null as "raw" | "notRaw" | null,
  /** The group change a pending raw change took away, to restore when raw is turned off. */
  groupBeforeRaw: null as {
    /** Pending group change saved before raw removed it, or null when none was pending. */
    pending: BulkValuePending | null;
  } | null,
};

/** Mutable pending state shared by the bulk dialog and write link. */
export const bulkState = {
  ...EMPTY_PENDING,
  /** Gallery ids selected for bulk editing. */
  selectedIds: [] as string[],
  /** Whether the Apollo link that sends pending fields has been installed. */
  linkInstalled: false,
  /** Whether a bulk update is currently being applied. */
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

/**
 * Subscribes to pending bulk state changes; returns the undo.
 *
 * @param listener - Called whenever the pending bulk state changes
 * @returns A function that removes the listener
 */
export function subscribeBulk(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Returns the current bulk-state revision number.
 *
 * @returns The current revision number
 */
export function bulkRevision(): number {
  return revision;
}

/** Clears every pending bulk field change, leaving selection and link state. */
export function resetBulkPending(): void {
  Object.assign(bulkState, EMPTY_PENDING);
}

/**
 * Whether the language, censorship, group and original rows apply.
 *
 * @param aggregate - Current mark state shared by the selected galleries
 * @returns Whether the language, censorship, group and original rows apply
 */
export function bulkFieldsActive(aggregate: "all" | "none" | "mixed"): boolean {
  return (
    bulkState.manga === "mark" ||
    (bulkState.manga === null && aggregate === "all")
  );
}
