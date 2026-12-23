/**
 * Language field presentation helpers shared by the field surfaces.
 *
 * @packageDocumentation
 */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import type {
  MangaToolsDescription,
  MangaToolsOption,
} from "@/core/plugin-api";
import type { ReactElement } from "react";
import { settings } from "@/core/settings";
import { isNoLanguage, languageOptions } from "@/core/fields/languages";
import { t } from "@/i18n";
import { Icon, solidGlyph } from "@/native/stash";
import type { MangaToolsUsualLanguage } from "@/core/plugin-api";

/**
 * A regional flag, drawn with the flag-icons CSS Stash loads globally.
 *
 * CSS rather than emoji: Windows' emoji font has no flag glyphs.
 *
 * @param props - Regional flag code and optional extra class name
 * @returns The flag element.
 */
export function Flag(props: { flag: string; className?: string }) {
  return (
    <span
      className={
        "fi fi-" + props.flag + (props.className ? " " + props.className : "")
      }
    />
  );
}

/**
 * The mark for "no linguistic content", drawn where a language draws its flag.
 *
 * Returns null for every other value, when flags are off, or when the glyph is
 * unavailable — callers use the null check to decide whether a mark was drawn.
 *
 * @param code - Language code to mark
 * @param className - Optional extra class name for the icon
 * @returns The mark element, or null when it does not apply.
 */
export function noLanguageMark(
  code: string,
  className?: string
): ReactElement | null {
  if (!settings.showFlags || !isNoLanguage(code)) return null;

  const glyph = solidGlyph("faCommentSlash");
  if (!glyph) return null;

  return (
    <Icon
      icon={glyph}
      className={
        "fa-fw manga-tools-language-mark" + (className ? " " + className : "")
      }
    />
  );
}

/**
 * The language badge, from an already-described value.
 *
 * A plain function so callers can check its result and the help panel can draw
 * the same badge without another component boundary.
 *
 * @param info - Described language value to draw
 * @param className - Optional extra class name for the badge
 * @returns The badge element.
 */
export function languageChip(info: MangaToolsDescription, className?: string) {
  const extra = className ? " " + className : "";

  // Unrecognised values are bounded and ellipsised; flags-off names are shown
  // whole, because clipping a real localised name makes the setting hard to use.
  if (!info.known) {
    return (
      <div className={"manga-tools-badge is-unknown" + extra}>{info.name}</div>
    );
  }
  if (!settings.showFlags) {
    return (
      <div className={"manga-tools-badge is-name" + extra}>{info.name}</div>
    );
  }

  if (!info.flag) {
    return (
      <div className={"manga-tools-badge" + extra} aria-label={info.name}>
        {noLanguageMark(info.code)}
      </div>
    );
  }

  return (
    <div className={"manga-tools-badge" + extra} aria-label={info.name}>
      <Flag flag={info.flag} />
    </div>
  );
}

/**
 * A language dropdown option: flag or no-language mark, then the localised name.
 *
 * @param option - Language option to format
 * @returns The formatted option element.
 */
export function formatLanguageOption(option: MangaToolsOption) {
  return (
    <span className="manga-tools-option">
      {settings.showFlags && option.flag ? (
        <Flag flag={option.flag} className="manga-tools-flag" />
      ) : (
        noLanguageMark(option.value, "manga-tools-flag")
      )}
      <span>{option.label}</span>
    </span>
  );
}

function isLanguageEnabled(code: string): boolean {
  return !settings.enabledLanguages || settings.enabledLanguages.has(code);
}

/**
 * The language options a dropdown may offer under the enabled-languages setting.
 *
 * @param locale - Locale used for the option labels
 * @returns The options whose languages are enabled.
 */
export function enabledLanguageOptions(locale: string): MangaToolsOption[] {
  return languageOptions(locale).filter((option) =>
    isLanguageEnabled(option.value)
  );
}

/**
 * The select option for an already-described language.
 *
 * @param description - Described language value
 * @returns The select option for the language.
 */
export function languageOptionFor(
  description: MangaToolsDescription
): MangaToolsOption {
  return {
    value: description.code,
    label: description.name,
    flag: description.flag,
  };
}

/**
 * A group's usual language, when offering it is allowed and new.
 *
 * @param usual - Usual language recorded for the group
 * @param currentCode - Language code already on the gallery
 * @returns The usual language to offer, or null when it is not offered.
 */
export function offeredUsualLanguage(
  usual: MangaToolsUsualLanguage | null | undefined,
  currentCode?: string
): MangaToolsUsualLanguage | null {
  if (!usual || !isLanguageEnabled(usual.code) || usual.code === currentCode) {
    return null;
  }
  return usual;
}

/**
 * The wording for the suggested-language chip.
 *
 * @param name - Suggested language name
 * @param count - Number of galleries carrying that language
 * @returns The chip's tooltip text.
 */
export function suggestedLanguageTitle(name: string, count: number): string {
  return `${t("mangaTools.fields.translationGroup.fill")} ${name} — ${t("mangaTools.fields.translationGroup.suggestedLanguage")} (${count})`;
}
