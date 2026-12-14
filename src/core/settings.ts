/**
 * The plugin's settings — one explicit piece of state, not a property bag on a
 * global.
 *
 * Everything here is what the settings page and `refreshSettings` write and
 * every surface reads: the feature switches, the field switches, the enabled
 * language list, the cover settings, the shops and the icon choices. Keeping it
 * in one module means the defaults are stated once and a reader can see the
 * whole shape of the configuration without following a window object.
 *
 * The object is mutable on purpose: it is the live settings snapshot, and every
 * `emit()` after a change redraws the surfaces that read it. Defaults are what
 * the plugin did before any setting was configurable.
 */
import { DEFAULT_ICONS, type IconChoices } from "../features/icons/icon-model";
import { builtinShops, type Shop } from "../features/shops/shop-model";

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

export const settings: PluginSettings = {
  fields: true,
  fieldLanguage: true,
  fieldCensorship: true,
  fieldTranslationGroup: true,
  fieldOriginal: true,
  enabledLanguages: null,
  sidebarFilters: null,
  showFlags: true,
  showCoverBadge: true,
  showDisabledFields: false,

  readerTakeover: true,
  physicalPages: false,
  shopLinks: false,
  manageChapters: true,

  openDetailsBlock: false,
  openEditBlock: true,
  hidePerformers: true,
  confirmUnmark: true,
  deleteOnUnmark: true,
  coverIcon: true,
  groupOrder: "name",

  shops: builtinShops(),
  icons: { ...DEFAULT_ICONS },

  readerSettingsRaw: null,
  settingsLoaded: false,
};

/**
 * Reads a boolean setting.
 *
 * Absent — which is what an install predating the setting has — reads as the
 * fallback, i.e. the plugin's default. A real boolean is taken as-is, and a
 * string is understood too, so a value hand-edited in the config cannot
 * silently read as true when false was meant.
 */
export function parseFlag(raw: unknown, fallback: boolean): boolean {
  if (raw === null || raw === undefined || raw === "") return fallback;
  if (typeof raw === "boolean") return raw;

  const s = String(raw).trim().toLowerCase();
  if (s === "false" || s === "0" || s === "no" || s === "off") return false;
  if (s === "true" || s === "1" || s === "yes" || s === "on") return true;

  return fallback;
}
