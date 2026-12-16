/**
 * Manga Tools — the censorship attribute
 *
 * What values it takes, and how one is drawn. The counterpart of languages.ts,
 * which does the same for the language attribute; the *name* of the field they
 * live in stays in fields.ts with the other two, because the list of names is the
 * one thing that has to agree everywhere.
 *
 * The split is deliberate and is the one this plugin makes: an attribute owns its
 * vocabulary and its presentation, and the surfaces own where things go. A
 * surface — the details block, the edit block — renders more than one attribute,
 * so an attribute does not own a surface; what it owns is how to draw *a value of
 * it*, wherever that value is being shown.
 *
 * The three states are two values and an absence, which is why there is a third
 * icon here at all. Absence means "nobody has said", and a selector expresses it
 * with its own clear button — the same arrangement the language dropdown has.
 */

// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { t } from "@/i18n";
import { SlotIcon } from "@/features/icons/icons";
import type { MangaToolsOption } from "@/core/plugin-api";

/**
 * The values the field takes, in the order the selector lists them.
 *
 * Both lower case, and matching is case-insensitive like everything else. Note
 * that a boolean would not do: a key that is absent, a key set to "false", and a
 * key holding junk would then have to be told apart, and only the first is a state
 * the reader chose.
 */
export const CENSORSHIP_VALUES = ["censored", "uncensored"] as const;

export type CensorshipValue = (typeof CENSORSHIP_VALUES)[number];

/**
 * Normalises a stored value to one of CENSORSHIP_VALUES, or "" when it is not one
 * of them.
 *
 * Unlike the language normalizer, an unrecognised value is *not* echoed back:
 * with exactly two values and no aliases there is nothing it could mean, and the
 * selector has no way to draw it. It reads as "not marked" instead, and stays in
 * the gallery until something writes over it — the plugin never rewrites data it
 * did not put there.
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

/**
 * The state's icon, or nothing at all.
 *
 * Drawn from the settings' `censored` / `uncensored` slots — the same two icons
 * the dialog offers, on every surface that shows a state: the details row, the
 * selector's menu, the sidebar's filter. An unknown value draws nothing rather
 * than guessing: the value is what the reader stored, and the two states are the
 * only ones this field has.
 */
export function CensorshipIcon(props: { value: string }) {
  const value = normalizeCensorship(props.value);
  return value ? (
    <SlotIcon slot={value} className="manga-tools-censorship-icon" />
  ) : null;
}

/** The plugin's own word for a state, for a tooltip or a label */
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

/**
 * One option of the selector: the state's icon, then its name.
 *
 * react-select draws this for the menu item and for the value in the box, so the
 * two always agree — the same arrangement as the language dropdown's flag.
 * `.manga-tools-option` is the class that spaces the two apart.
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
