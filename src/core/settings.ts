/**
 * The plugin's settings — one explicit piece of state, not a property bag on a
 * global.
 *
 * Everything here is what the settings page and `refreshSettings` write and
 * every surface reads: the feature switches, the field switches, the enabled
 * language list, the cover settings, the shops and the icon choices. Keeping it
 * in one module means the defaults are stated once and a reader can see the
 * whole shape of the configuration without a window global.
 *
 * The object is mutable on purpose: it is the live settings snapshot, and every
 * `emit()` after a change redraws the surfaces that read it. Defaults come from
 * the settings registry (`settings-registry.ts`), not from this file.
 */
import { DEFAULT_ICONS, type IconChoices } from "@/features/icons/icon-model";
import { builtinShops, type Shop } from "@/features/shops/shop-model";
import { settingBool, settingEnum } from "./settings-registry";

export { parseFlag } from "./settings-registry";

export type GroupOrder = "name" | "use";

export interface PluginSettings {
  /** The master switch for the four fields below */
  fields: boolean;
  fieldLanguage: boolean;
  fieldCensorship: boolean;
  fieldTranslationGroup: boolean;
  fieldOriginal: boolean;
  /** The languages the edit-page dropdown offers; null means every one */
  enabledLanguages: Set<string> | null;
  /** The sidebar filters to offer; null means every one whose field is on */
  sidebarFilters: Set<string> | null;
  showFlags: boolean;
  showCoverBadge: boolean;
  showDisabledFields: boolean;

  readerTakeover: boolean;
  physicalPages: boolean;
  shopLinks: boolean;
  manageChapters: boolean;

  openDetailsBlock: boolean;
  openEditBlock: boolean;
  hidePerformers: boolean;
  confirmUnmark: boolean;
  deleteOnUnmark: boolean;
  coverIcon: boolean;
  groupOrder: GroupOrder;

  /** The shop list in force, and the icon choice for each slot */
  shops: Shop[];
  icons: IconChoices;

  /** The reading half's settings as one JSON string, or null when never set */
  readerSettingsRaw: string | null;
  /** Whether a successful configuration read has happened */
  settingsLoaded: boolean;
}

/**
 * The settings a fresh plugin starts from, taken from the registry so the
 * defaults exist in one place (`settings.json`) rather than being spelled again
 * here. The JSON-shaped settings come from their own readers, which own fallback
 * behaviour for an unreadable value.
 */
export const settings: PluginSettings = {
  fields: settingBool(null, "fields"),
  fieldLanguage: settingBool(null, "fieldLanguage"),
  fieldCensorship: settingBool(null, "fieldCensorship"),
  fieldTranslationGroup: settingBool(null, "fieldTranslationGroup"),
  fieldOriginal: settingBool(null, "fieldOriginal"),
  enabledLanguages: null,
  sidebarFilters: null,
  showFlags: settingBool(null, "showFlags"),
  showCoverBadge: settingBool(null, "showCoverBadge"),
  showDisabledFields: settingBool(null, "showDisabledFields"),

  readerTakeover: settingBool(null, "readerTakeover"),
  physicalPages: settingBool(null, "physicalPages"),
  shopLinks: settingBool(null, "shopLinks"),
  manageChapters: settingBool(null, "manageChapters"),

  openDetailsBlock: settingBool(null, "openDetailsBlock"),
  openEditBlock: settingBool(null, "openEditBlock"),
  hidePerformers: settingBool(null, "hidePerformers"),
  confirmUnmark: settingBool(null, "confirmUnmark"),
  deleteOnUnmark: settingBool(null, "deleteOnUnmark"),
  coverIcon: settingBool(null, "coverIcon"),
  groupOrder: settingEnum(null, "groupOrder") as GroupOrder,

  shops: builtinShops(),
  icons: { ...DEFAULT_ICONS },

  readerSettingsRaw: null,
  settingsLoaded: false,
};

/** The normalized fields a write patch may carry; runtime state is not one. */
export type WritableSettings = Omit<PluginSettings, "settingsLoaded">;
export type SettingsPatch = Partial<WritableSettings>;
