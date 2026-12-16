/** Translation group field presentation. */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { settings } from "@/core/settings";
import { Flag } from "./language";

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
