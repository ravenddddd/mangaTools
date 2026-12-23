/**
 * Manga Tools — the censorship field's vocabulary.
 *
 * Pure data and normalization, the counterpart to languages.ts. Presentation
 * lives in features/fields/censorship.tsx.
 *
 * @packageDocumentation
 */

/**
 * Canonical values, in selector order. Strings rather than a boolean so an
 * absent key, `"false"` and junk remain distinguishable.
 */
export const CENSORSHIP_VALUES = ["censored", "uncensored"] as const;

/** One of the two censorship values a gallery can carry. */
export type CensorshipValue = (typeof CENSORSHIP_VALUES)[number];

/**
 * Canonicalises a stored value, case-insensitively, or returns "".
 *
 * Unrecognised values are not echoed back: with two values and no aliases they
 * read as "not marked" without rewriting the gallery.
 *
 * @param raw - The stored value to normalize.
 * @returns The canonical value, or "" when unrecognised.
 */
export const normalizeCensorship = (raw: unknown): CensorshipValue | "" => {
  const s = String(raw ?? "")
    .trim()
    .toLowerCase();
  return CENSORSHIP_VALUES.find((value) => value === s) ?? "";
};
