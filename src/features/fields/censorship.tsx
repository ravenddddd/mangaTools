/**
 * Manga Tools — the censorship attribute.
 *
 * Vocabulary and presentation only; the field name stays in core/fields.ts. The
 * three states are two values and an absence, the latter expressed by a clear
 * button like the language dropdown.
 */

// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { t } from "@/i18n";
import { SlotIcon } from "@/features/icons/icons";
import type { MangaToolsOption } from "@/core/plugin-api";

/**
 * Canonical values, in selector order. Strings rather than a boolean so an
 * absent key, `"false"` and junk remain distinguishable.
 */
export const CENSORSHIP_VALUES = ["censored", "uncensored"] as const;

export type CensorshipValue = (typeof CENSORSHIP_VALUES)[number];

/**
 * Canonicalises a stored value, case-insensitively, or returns "".
 *
 * Unrecognised values are not echoed back: with two values and no aliases they
 * read as "not marked" without rewriting the gallery.
 */
export const normalizeCensorship = (raw: unknown): CensorshipValue | "" => {
  if (typeof raw === "string") {
    const exact = CENSORSHIP_VALUES.find((value) => value === raw);
    if (exact) return exact;
  }
  const s = String(raw ?? "")
    .trim()
    .toLowerCase();
  return CENSORSHIP_VALUES.find((value) => value === s) ?? "";
};

/** The state's slot icon, or nothing for an unrecognised value. */
export function CensorshipIcon(props: { value: string }) {
  const value = normalizeCensorship(props.value);
  return value ? (
    <SlotIcon slot={value} className="manga-tools-censorship-icon" />
  ) : null;
}

/** The plugin's own word for a state, for a tooltip or a label. */
export const censorshipLabel = (value: string): string => {
  const normalized = normalizeCensorship(value);
  if (normalized === "censored") return t("mangaTools.censorship.censored");
  if (normalized === "uncensored") return t("mangaTools.censorship.uncensored");
  return t("mangaTools.censorship.unset");
};

/** The selector's two options, shared by every surface that offers the field. */
export function censorshipOptions(): MangaToolsOption[] {
  return CENSORSHIP_VALUES.map((value) => ({
    value,
    label: censorshipLabel(value),
    flag: null,
  }));
}

/** A censorship dropdown option: slot icon then localised name. */
export function formatCensorshipOption(option: {
  value: string;
  label: string;
}) {
  return (
    <span className="manga-tools-option">
      <CensorshipIcon value={option.value} />
      {option.label}
    </span>
  );
}
