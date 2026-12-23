/**
 * The sidebar-filter multiselect on the settings page.
 *
 * @packageDocumentation
 */
// biome-ignore lint/correctness/noUnusedImports: used by the classic JSX transform
import { React } from "@/ui/react";
import { t } from "@/i18n";
import { useLocale } from "@/ui/use-locale";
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
  mergeHiddenSidebarFilters,
  parseSidebarFilters,
  serializeSidebarFilters,
} from "@/core/fields";
import { MultiSelectSetting } from "./settings-controls";

/**
 * Which of the plugin's filters the gallery sidebar offers. Only filters whose
 * fields are on are listed; changing the selection writes hidden filters back
 * as ticked so they return enabled when their field is turned back on.
 *
 * @param props - Component props, carrying the settings persist callback
 * @returns The multiselect setting, or null when no individual field is shown.
 */
export function SidebarFiltersSetting(props: {
  persist: (patch: SettingsPatch) => void;
}) {
  useLocale();
  const persist = props.persist;

  // Hide the row when no individual field is on.
  if (!anyFieldShowing()) return null;

  const available = SIDEBAR_FILTERS.filter((name) => fieldShowing(name));

  const labelOf = (name: string): string => {
    if (name === "language") return fieldLabel();
    if (name === "censorship") return censorshipHeading();
    if (name === "translationGroup") return translationGroupHeading();
    return t("mangaTools.fields.original.isOriginal");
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
      heading={t("mangaTools.settings.fields.sidebarFilters")}
      subHeading={t("mangaTools.settings.fields.sidebarFilters.hint")}
      placeholder={t("mangaTools.settings.fields.sidebarFilters.placeholder")}
      value={value}
      options={options}
      onChange={(selected) => {
        const ticked = (selected || []).map((o) => o.value);
        persist({
          sidebarFilters: parseSidebarFilters(
            serializeSidebarFilters(mergeHiddenSidebarFilters(ticked))
          ),
        });
      }}
    />
  );
}
