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
 * the settings registry (`registry.ts`), not from this file.
 */
import { DEFAULT_ICONS, type IconChoices } from "@/features/icons/icon-model";
import { builtinShops, type Shop } from "@/features/shops/shop-model";
import type { MangaReaderStoredSettings } from "./reader";
import {
  settingBool,
  settingDefault,
  settingEnum,
  settingText,
} from "./registry";

export { parseFlag } from "./registry";

/** How translation groups are ordered in the menu. */
export type GroupOrder = "name" | "use";

/** The plugin's live settings, parsed from its stored map. */
export interface PluginSettings {
  /** Plugin-only UI language code, or "" to follow Stash */
  uiLocale: string;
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

  readerTakeover: boolean;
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

  /** The reading half's settings, in their stored per-mode shape */
  readerSettings: MangaReaderStoredSettings;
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
  uiLocale: settingText(null, "uiLocale"),
  fields: settingBool(null, "fields"),
  fieldLanguage: settingBool(null, "fieldLanguage"),
  fieldCensorship: settingBool(null, "fieldCensorship"),
  fieldTranslationGroup: settingBool(null, "fieldTranslationGroup"),
  fieldOriginal: settingBool(null, "fieldOriginal"),
  enabledLanguages: null,
  sidebarFilters: null,
  showFlags: settingBool(null, "showFlags"),
  showCoverBadge: settingBool(null, "showCoverBadge"),

  readerTakeover: settingBool(null, "readerTakeover"),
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

  readerSettings: settingDefault("readerSettings") as MangaReaderStoredSettings,
  settingsLoaded: false,
};

/** The normalized fields a write patch may carry; runtime state is not one. */
export type WritableSettings = Omit<PluginSettings, "settingsLoaded">;
/** A partial settings update written through saveSettings. */
export type SettingsPatch = Partial<WritableSettings>;
