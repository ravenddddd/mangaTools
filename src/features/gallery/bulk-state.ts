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

export const bulkState = {
  ...EMPTY_PENDING,
  selectedIds: [] as string[],
  linkInstalled: false,
  applying: false,
};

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
