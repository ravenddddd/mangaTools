/** Mutable state shared by the bulk rows and the Apollo link that sends them. */
export type BulkValuePending =
  | { kind: "set"; value: string }
  | { kind: "remove" };

export const bulk = {
  language: null as BulkValuePending | null,
  censorship: null as BulkValuePending | null,
  group: null as BulkValuePending | null,
  manga: null as "mark" | "unmark" | null,
  original: null as "raw" | "notRaw" | null,
  groupBeforeRaw: null as { pending: BulkValuePending | null } | null,
  selectedIds: [] as string[],
  linkInstalled: false,
};
