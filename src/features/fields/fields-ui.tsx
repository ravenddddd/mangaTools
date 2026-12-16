/**
 * Language and field presentation helpers shared by the field surfaces: flags,
 * the no-language mark, the badge chip, and the option formatters.
 *
 * Down, never sideways: these read the language, field, and native modules and
 * nothing else of this plugin's. See store.ts for the tools half's layering.
 */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import type {
  MangaToolsDescription,
  MangaToolsOption,
} from "@/core/plugin-api";
import type { ReactElement } from "react";
import { settings } from "@/core/settings";
import { isNoLanguage } from "@/core/languages";
import { hasIcon, Icon, solidGlyph } from "@/native/stash";

/**
 * A regional flag, drawn with the flag-icons CSS Stash loads globally.
 *
 * CSS rather than emoji: Windows' emoji font has no flag glyphs.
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
 * Returns null for every other value, when flags are off, or when the glyph or
 * Icon is unavailable — callers use the null check to decide whether a mark was
 * drawn.
 */
export function noLanguageMark(
  code: string,
  className?: string
): ReactElement | null {
  if (!settings.showFlags || !isNoLanguage(code)) return null;

  if (!hasIcon()) return null;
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

/** A language dropdown option: flag or no-language mark, then the localised name. */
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

type NativeFieldClasses = {
  group: string;
  label: string;
  control: string;
};

export type MangaToolsGroupOption = {
  value: string;
  label: string;
  /** The wording for the create entry, already localised. */
  createLabel?: string;
  /**
   * The language this group's galleries usually carry for the menu hint, or
   * null when there is nothing to say. Both forms because "Show flags" is read
   * while react-select renders.
   */
  hint?: { flag: string | null; name: string } | null;
};

/**
 * A group option: name in the value box, and in the menu the create offer or
 * the group's usual-language hint.
 *
 * Options carry everything drawn here because react-select calls this during
 * render, where hooks cannot be used.
 */
export function formatGroupOption(
  option: MangaToolsGroupOption,
  meta?: { context?: string }
) {
  if (meta?.context !== "menu") return option.label;

  const hint = option.hint ? (
    settings.showFlags && option.hint.flag ? (
      <Flag
        flag={option.hint.flag}
        className="manga-tools-flag manga-tools-hint"
      />
    ) : (
      <span className="manga-tools-hint-text">{option.hint.name}</span>
    )
  ) : null;

  if (!option.createLabel) {
    if (!hint) return option.label;
    return (
      <span className="manga-tools-group-option">
        <span>{option.label}</span>
        {hint}
      </span>
    );
  }

  return <span className="manga-tools-option">{option.createLabel}</span>;
}

/**
 * Copies the label/control classes from Stash's own studio field row.
 *
 * Column widths differ between Stash versions, so mirroring the row already on
 * screen keeps this plugin's rows aligned without hard-coding breakpoints.
 */
export function readNativeFieldClasses(
  anchor: Element | null
): NativeFieldClasses | null {
  if (!anchor) return null;

  const label = anchor.querySelector("label");
  const control = label?.nextElementSibling;
  if (!label || !control) return null;

  return {
    group: anchor.className,
    label: label.className,
    control: control.className,
  };
}
