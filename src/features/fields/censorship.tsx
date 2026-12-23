/**
 * Manga Tools — the censorship attribute's presentation.
 *
 * Vocabulary and normalization live in core/censorship.ts. The three states are
 * two values and an absence, the latter expressed by a clear button like the
 * language dropdown.
 *
 * @packageDocumentation
 */

// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { t } from "@/i18n";
import { SlotIcon } from "@/features/icons/icons";
import type { MangaToolsOption } from "@/core/plugin-api";
import {
  CENSORSHIP_VALUES,
  normalizeCensorship,
} from "@/core/fields/censorship";

/**
 * The state's slot icon, or nothing for an unrecognised value.
 *
 * @param props - The component props
 * @returns The slot icon, or null for an unrecognised value.
 */
export function CensorshipIcon(props: { value: string }) {
  const value = normalizeCensorship(props.value);
  return value ? (
    <SlotIcon slot={value} className="manga-tools-censorship-icon" />
  ) : null;
}

/**
 * The plugin's own word for a state, for a tooltip or a label.
 *
 * @param value - The stored censorship value
 * @returns The localised label, or the unset label.
 */
export const censorshipLabel = (value: string): string => {
  const normalized = normalizeCensorship(value);
  if (normalized === "censored")
    return t("mangaTools.fields.censorship.censored");
  if (normalized === "uncensored")
    return t("mangaTools.fields.censorship.uncensored");
  return t("mangaTools.fields.censorship.unset");
};

/**
 * The selector's two options, shared by every surface that offers the field.
 *
 * @returns The two censorship options.
 */
export function censorshipOptions(): MangaToolsOption[] {
  return CENSORSHIP_VALUES.map((value) => ({
    value,
    label: censorshipLabel(value),
    flag: null,
  }));
}

/**
 * A censorship dropdown option: slot icon then localised name.
 *
 * @param option - The option to render
 * @returns The formatted option element.
 */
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
