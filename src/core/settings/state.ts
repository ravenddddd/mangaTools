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
 *
 * @packageDocumentation
 */
import { DEFAULT_ICONS, type IconChoices } from "@/features/icons/icon-model";
import { builtinShops, type Shop } from "@/features/shops/shop-model";
import type { MangaReaderStoredSettings } from "./reader";
import {
  parseFlag,
  parseSettingEnum,
  settingBool,
  settingDefault,
  settingEnum,
  settingText,
} from "./registry";

export {
  parseFlag,
  parseSettingEnum,
  settingValues,
} from "./registry";

/** How translation groups are ordered in the menu. */
export type GroupOrder = "name" | "use";

/** Which file galleries hide Stash's Images/Add tab bar. */
export type HideFileGalleryTabsMode = "off" | "manga" | "all";

/** Which lightboxes use the plugin's reader instead of Stash's. */
export type ReaderTakeoverMode = "off" | "manga" | "all" | "everything";

/** How gallery pages are loaded into the reader. */
export type GalleryLoadingMode = "all" | "paged";

/**
 * Reads the reader takeover scope, including the boolean values older builds
 * stored for it: true was the marked-galleries scope and false was off.
 *
 * @param raw - The stored value
 * @returns The takeover scope
 */
export function parseReaderTakeover(raw: unknown): ReaderTakeoverMode {
  const choice = parseSettingEnum("readerTakeover", raw) as ReaderTakeoverMode;
  if (choice === settingDefault("readerTakeover") && !parseFlag(raw, true)) {
    return "off";
  }
  return choice;
}

/** The plugin's live settings, parsed from its stored map. */
export interface PluginSettings {
  /** Plugin-only UI language code, or "" to follow Stash */
  uiLocale: string;
  /** The master switch for the four fields below */
  fields: boolean;
  /** Whether the language field is shown */
  fieldLanguage: boolean;
  /** Whether the censorship field is shown */
  fieldCensorship: boolean;
  /** Whether the translation group field is shown */
  fieldTranslationGroup: boolean;
  /** Whether the original-text field is shown */
  fieldOriginal: boolean;
  /** The languages the edit-page dropdown offers; null means every one */
  enabledLanguages: Set<string> | null;
  /** The sidebar filters to offer; null means every one whose field is on */
  sidebarFilters: Set<string> | null;
  /** Whether flags are drawn beside language names */
  showFlags: boolean;
  /** Whether the language badge is drawn on gallery covers */
  showCoverBadge: boolean;

  /** Which lightboxes use the plugin's reader instead of Stash's */
  readerTakeover: ReaderTakeoverMode;
  /** Whether gallery pages load all at once or by page chunks */
  galleryLoading: GalleryLoadingMode;
  /** Whether paged Stash image lists follow the reader across page boundaries */
  syncListPage: boolean;
  /** Whether shop links are recognised and badged */
  shopLinks: boolean;
  /** Whether the plugin takes over the Chapters tab */
  manageChapters: boolean;

  /** Whether the manga info section starts expanded */
  openDetailsBlock: boolean;
  /** Whether the manga info block starts expanded */
  openEditBlock: boolean;
  /** Whether the performers field is hidden on the edit page */
  hidePerformers: boolean;
  /** Which folder- and zip-based galleries hide the Images/Add tabs */
  hideFileGalleryTabs: HideFileGalleryTabsMode;
  /** Whether unmarking a gallery asks for confirmation first */
  confirmUnmark: boolean;
  /** Whether unmarking clears the plugin's custom fields */
  deleteOnUnmark: boolean;
  /** Whether the manga icon is drawn on gallery covers */
  coverIcon: boolean;
  /** How translation group names are ordered in the edit form's list */
  groupOrder: GroupOrder;

  /** The shop list in force, and the icon choice for each slot */
  shops: Shop[];
  /** The icon chosen for each slot */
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

  readerTakeover: parseReaderTakeover(null),
  galleryLoading: settingEnum(null, "galleryLoading") as GalleryLoadingMode,
  syncListPage: settingBool(null, "syncListPage"),
  shopLinks: settingBool(null, "shopLinks"),
  manageChapters: settingBool(null, "manageChapters"),

  openDetailsBlock: settingBool(null, "openDetailsBlock"),
  openEditBlock: settingBool(null, "openEditBlock"),
  hidePerformers: settingBool(null, "hidePerformers"),
  hideFileGalleryTabs: settingEnum(
    null,
    "hideFileGalleryTabs"
  ) as HideFileGalleryTabsMode,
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
