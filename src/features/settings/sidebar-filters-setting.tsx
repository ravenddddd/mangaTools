/** The sidebar-filter multiselect on the settings page. */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { t } from "@/i18n";
import { useLocale } from "@/i18n/use-locale";
import { resolveSelect } from "@/features/fields/fields-ui";
import { fieldLabel } from "@/features/filters/filter-model";
import { settings, type SettingsPatch } from "@/core/settings";
import {
  SIDEBAR_FILTERS,
  anyFieldShowing,
  fieldShowing,
  parseSidebarFilters,
  serializeSidebarFilters,
} from "@/core/fields";
import type { MangaToolsFieldName, MangaToolsOption } from "@/core/plugin-api";

/**
 * Which of this plugin's filters the gallery list's sidebar offers.
 *
 * The same control the enabled-languages setting uses — a multiselect over a
 * fixed list, written to a comma-separated string — because it is the same kind of
 * question: which of these do you want.
 *
 * **The list holds only filters whose fields are on**, and that is the whole of how
 * the two settings are allowed to disagree: a filter for a field this plugin does
 * not manage has nothing to ask about, so it is not offered here either. It is
 * deliberately *not* remembered while it is hidden — see filterShowing — so turning
 * a field off and on again brings its filter back on, at the default, rather than
 * at whatever it happened to be. That is why the write below adds the hidden names
 * back **as ticked**: what the reader cannot see, they cannot choose, and a state
 * kept in secret is worse than one that starts fresh.
 */
export function SidebarFiltersSetting(props: {
  persist: (patch: SettingsPatch) => void;
}) {
  useLocale();
  const Select = resolveSelect();
  const persist = props.persist;
  if (!Select) return null;

  // The parent custom-fields switch hides this row with the master off; this
  // guard covers the remaining case where the master is on but all four
  // individual fields are off. With nothing to filter, an empty list of nothing
  // to choose from is worse than no row. The setting itself is not forgotten —
  // it is read again the moment a field is back on.
  if (!anyFieldShowing()) return null;

  const available = SIDEBAR_FILTERS.filter((name) =>
    fieldShowing(name as MangaToolsFieldName)
  );

  const labelOf = (name: string): string => {
    if (name === "language") return fieldLabel();
    if (name === "censorship") return t("mangaTools.censorship.heading");
    if (name === "translationGroup")
      return t("mangaTools.translationGroup.heading");
    return t("mangaTools.filter.original.isOriginal");
  };

  const options = available.map((name) => ({
    value: name,
    label: labelOf(name),
    flag: null,
  }));
  const value = options.filter(
    (o) =>
      settings.sidebarFilters === null || settings.sidebarFilters.has(o.value)
  );

  return (
    <div className="setting manga-tools-settings">
      <div className="manga-tools-settings-block">
        <h3>{t("mangaTools.settings.sidebarFilters.heading")}</h3>
        <div className="sub-heading">
          {t("mangaTools.settings.sidebarFilters.description")}
        </div>
        <div className="manga-tools-settings-control">
          <Select
            className="manga-tools-settings-select"
            classNamePrefix="react-select"
            // An id, so the tests can find this box the way they find the switches
            // rather than by reading its placeholder in one locale.
            inputId="mangaTools-sidebarFilters"
            isMulti
            isClearable
            menuPlacement="auto"
            placeholder={t("mangaTools.settings.sidebarFilters.placeholder")}
            value={value}
            options={options}
            components={{ IndicatorSeparator: () => null }}
            onChange={(selected: MangaToolsOption[] | null) => {
              const ticked = (selected || []).map((o) => o.value);
              // The hidden ones are written back as on: see the note above.
              const hidden = SIDEBAR_FILTERS.filter(
                (name) => available.indexOf(name as MangaToolsFieldName) === -1
              );
              const all = ticked.concat(hidden as string[]);

              persist({
                sidebarFilters: parseSidebarFilters(
                  serializeSidebarFilters(all)
                ),
              });
            }}
          />
        </div>
      </div>
    </div>
  );
}
