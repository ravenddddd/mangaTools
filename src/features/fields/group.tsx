/**
 * Translation group field presentation.
 *
 * @packageDocumentation
 */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { settings } from "@/core/settings";
import { groupKey, sameTranslationGroup } from "@/core/fields";
import { describe } from "@/core/fields/languages";
import { t } from "@/i18n";
import { Flag } from "./language";
import type { MangaToolsUsualLanguageMap } from "@/core/plugin-api";

/** One option in the translation-group menu. */
export type MangaToolsGroupOption = {
  /** Group name passed as the selected value. */
  value: string;
  /** Group name shown in the input and the menu. */
  label: string;
  /** The wording for the create entry, already localised. */
  createLabel?: string;
  /**
   * The language this group's galleries usually carry for the menu hint, or
   * null when there is nothing to say. Both forms because "Show flags" is read
   * while react-select renders.
   */
  hint?: {
    /** Flag code of the usual language, or null when there is none. */
    flag: string | null;
    /** Localised name of the usual language, shown when flags are off. */
    name: string;
  } | null;
};

/**
 * A group option: name in the value box, and in the menu the create offer or
 * the group's usual-language hint.
 *
 * Options carry everything drawn here because react-select calls this during
 * render, where hooks cannot be used.
 *
 * @param option - The group option to format
 * @param meta - react-select state, whose context tells the menu from the value box
 * @returns The option's label, or the menu element
 */
export function formatGroupOption(
  option: MangaToolsGroupOption,
  meta?: { context?: string }
) {
  if (meta?.context !== "menu") return option.label;
  if (option.createLabel) {
    return <span className="manga-tools-option">{option.createLabel}</span>;
  }
  if (!option.hint) return option.label;

  return (
    <span className="manga-tools-group-option">
      <span>{option.label}</span>
      {settings.showFlags && option.hint.flag ? (
        <Flag
          flag={option.hint.flag}
          className="manga-tools-flag manga-tools-hint"
        />
      ) : (
        <span className="manga-tools-hint-text">{option.hint.name}</span>
      )}
    </span>
  );
}

/**
 * Builds the group menu: a create entry for new text, then known groups with
 * the ones matching the agreed language first.
 *
 * @param params - The known groups, current text, usual languages, language and locale
 * @returns The group menu options
 */
export function buildGroupOptions(params: {
  known: string[];
  groupName: string;
  usualLanguages: MangaToolsUsualLanguageMap;
  currentLanguage: string;
  locale: string;
}): MangaToolsGroupOption[] {
  const { known, groupName, usualLanguages, currentLanguage, locale } = params;
  const usualOf = (name: string) => usualLanguages[groupKey(name)];
  const namesANewGroup =
    !!groupName && !known.some((name) => sameTranslationGroup(name, groupName));
  const matched: string[] = [];
  const rest: string[] = [];
  for (const name of known) {
    const usual = usualOf(name);
    const matches = !!currentLanguage && usual?.code === currentLanguage;
    (matches ? matched : rest).push(name);
  }
  const ordered = matched.concat(rest);

  return [
    ...(namesANewGroup
      ? [
          {
            value: groupName,
            label: groupName,
            createLabel: t("native.actions.create") + ' "' + groupName + '"',
          },
        ]
      : []),
    ...ordered.map((name): MangaToolsGroupOption => {
      const usual = usualOf(name);
      const described = usual ? describe(usual.code, locale) : null;
      return {
        value: name,
        label: name,
        hint: described ? { flag: described.flag, name: described.name } : null,
      };
    }),
  ];
}
