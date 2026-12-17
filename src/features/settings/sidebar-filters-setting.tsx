/** The sidebar-filter multiselect on the settings page. */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { t } from "@/i18n";
import { useLocale } from "@/i18n/use-locale";
import {
  censorshipHeading,
  fieldLabel,
  translationGroupHeading,
} from "@/features/filters/filter-labels";
import { settings, type SettingsPatch } from "@/core/settings";
import {
  SIDEBAR_FILTERS,
  anyFieldShowing,
  fieldShowing,
  parseSidebarFilters,
  serializeSidebarFilters,
} from "@/core/fields";
import { MultiSelectSetting } from "./settings-controls";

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
  const persist = props.persist;

  // The parent custom-fields switch hides this row with the master off; this
  // guard covers the remaining case where the master is on but all four
  // individual fields are off. With nothing to filter, an empty list of nothing
  // to choose from is worse than no row. The setting itself is not forgotten —
  // it is read again the moment a field is back on.
  if (!anyFieldShowing()) return null;

  const available = SIDEBAR_FILTERS.filter((name) => fieldShowing(name));

  const labelOf = (name: string): string => {
    if (name === "language") return fieldLabel();
    if (name === "censorship") return censorshipHeading();
    if (name === "translationGroup") return translationGroupHeading();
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
    <MultiSelectSetting
      inputId="mangaTools-sidebarFilters"
      heading={t("mangaTools.settings.sidebarFilters.heading")}
      subHeading={t("mangaTools.settings.sidebarFilters.description")}
      placeholder={t("mangaTools.settings.sidebarFilters.placeholder")}
      value={value}
      options={options}
      onChange={(selected) => {
        const ticked = (selected || []).map((o) => o.value);
        // The hidden ones are written back as on: see the note above.
        const hidden = SIDEBAR_FILTERS.filter(
          (name) => !available.includes(name)
        );
        persist({
          sidebarFilters: parseSidebarFilters(
            serializeSidebarFilters([...ticked, ...hidden])
          ),
        });
      }}
    />
  );
}
