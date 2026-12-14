/**
 * Reading and writing the plugin's settings in Stash's configuration.
 *
 * Kept separate from the gallery store: the settings page, the reader's own
 * settings write and the startup refresh all need this, and none of them needs
 * the gallery map. The live values themselves are in `core/settings.ts`.
 */
import { parseEnabledLanguages, serializeEnabledLanguages } from "./languages";
import {
  SIDEBAR_FILTERS,
  parseSidebarFilters,
  serializeSidebarFilters,
} from "./fields";
import { parseFlag, settings } from "./settings";
import { setReaderSettingsWriter } from "./reader-settings-bridge";
import { gqlDoc } from "./plugin-api";
import { stashClient } from "./client";
import { emit } from "./events";
import { PLUGIN_ID } from "./plugin-id";
import { shopsFromJson, shopsToJson } from "@/features/shops/shop-model";
import { iconsFromJson, iconsToJson } from "@/features/icons/icon-model";

/**
 * Every switch that says whether the plugin does something at all: on.
 *
 * Which is what it always did — there was no way to turn any of it off — so an install
 * that has never been touched behaves just as it did, and these settings only ever take
 * something away. Declared here rather than down with the other defaults because the
 * values below read it: a constant used above its declaration is in its dead zone, and
 * the same trap is written down for the reader's own published constants.
 */
const FEATURE_ON_BY_DEFAULT = true;

/**
 * Whether a gallery is read by physical files rather than by images.
 *
 * **Off by default**, unlike the rest: it changes what a page is, and a library
 * that never asks for it must keep the page list it always had — including not
 * fetching the file list that the mode is built on.
 */
const PHYSICAL_PAGES_BY_DEFAULT = false;

/**
 * Whether links to the four shops are recognised and shown.
 *
 * **Off by default**: it adds marks to the link inputs and a row to the manga
 * info block, and a reader who never asked for it should see neither.
 */
const SHOP_LINKS_BY_DEFAULT = false;

/** Whether the refusal has already been said — it is one line, not one per click. */
let settingsSaveRefused = false;

let SETTINGS_QUERY: unknown = null;

function getSettingsQuery(): unknown {
  if (SETTINGS_QUERY) return SETTINGS_QUERY;

  // plugins is the PluginConfigMap scalar, so it needs no sub-selection.
  SETTINGS_QUERY = gqlDoc(
    [
      "query MangaToolsSettings {",
      "  configuration {",
      "    plugins",
      "  }",
      "}",
    ].join("\n"),
    "read settings"
  );

  return SETTINGS_QUERY;
}

/** What the settings query returns, as far as this plugin cares */
type SettingsPayload = {
  configuration?: {
    plugins?: { [pluginID: string]: { [key: string]: unknown } };
  };
};

/**
 * Refetches the plugin settings and updates settings.enabledLanguages.
 *
 * Runs on startup and on every navigation, so a change made on the settings
 * page is picked up as soon as the user leaves it. (The settings UI also
 * updates the value directly when it saves, but navigation re-reads it from
 * the source of truth.)
 */
export function refreshSettings(): void {
  const query = getSettingsQuery();
  if (!query) return;

  const client = stashClient();
  if (!client) return;

  client
    // no-cache rather than network-only: `configuration` is a singleton with no
    // id, and writing a result like that into Apollo's normalised cache is what
    // makes it complain that ConfigResult "either needs an ID or a custom merge
    // function" — on every page load, from a read this plugin does not want
    // cached in the first place. It is re-read on every navigation anyway.
    .query({ query: query, fetchPolicy: "no-cache" })
    .then((res) => {
      const data = res?.data as SettingsPayload | undefined;
      const plugins = data?.configuration?.plugins;
      const pluginCfg = plugins?.[PLUGIN_ID];
      settings.enabledLanguages = parseEnabledLanguages(
        pluginCfg ? pluginCfg.enabledLanguages : null
      );
      // Absent means "every filter whose field is on", which is what the plugin did
      // before this setting existed.
      settings.sidebarFilters = parseSidebarFilters(
        pluginCfg ? pluginCfg.sidebarFilters : null
      );
      // Absent reads as the default (on), so an install predating these
      // settings keeps its behaviour until the user turns something off.
      // The four features, and the four fields under their master.
      settings.readerTakeover = parseFlag(
        pluginCfg ? pluginCfg.readerTakeover : null,
        FEATURE_ON_BY_DEFAULT
      );
      settings.physicalPages = parseFlag(
        pluginCfg ? pluginCfg.physicalPages : null,
        PHYSICAL_PAGES_BY_DEFAULT
      );
      settings.shopLinks = parseFlag(
        pluginCfg ? pluginCfg.shopLinks : null,
        SHOP_LINKS_BY_DEFAULT
      );
      settings.manageChapters = parseFlag(
        pluginCfg ? pluginCfg.manageChapters : null,
        FEATURE_ON_BY_DEFAULT
      );
      settings.fields = parseFlag(
        pluginCfg ? pluginCfg.fields : null,
        FEATURE_ON_BY_DEFAULT
      );
      settings.fieldLanguage = parseFlag(
        pluginCfg ? pluginCfg.fieldLanguage : null,
        FEATURE_ON_BY_DEFAULT
      );
      settings.fieldCensorship = parseFlag(
        pluginCfg ? pluginCfg.fieldCensorship : null,
        FEATURE_ON_BY_DEFAULT
      );
      settings.fieldTranslationGroup = parseFlag(
        pluginCfg ? pluginCfg.fieldTranslationGroup : null,
        FEATURE_ON_BY_DEFAULT
      );
      settings.fieldOriginal = parseFlag(
        pluginCfg ? pluginCfg.fieldOriginal : null,
        FEATURE_ON_BY_DEFAULT
      );
      settings.coverIcon = parseFlag(
        pluginCfg ? pluginCfg.coverIcon : null,
        FEATURE_ON_BY_DEFAULT
      );
      settings.confirmUnmark = parseFlag(
        pluginCfg ? pluginCfg.confirmUnmark : null,
        FEATURE_ON_BY_DEFAULT
      );
      settings.deleteOnUnmark = parseFlag(
        pluginCfg ? pluginCfg.deleteOnUnmark : null,
        FEATURE_ON_BY_DEFAULT
      );
      // A value this build does not know reads as the default, the way every other
      // setting's unknown value does: "name" is what every list used before this
      // setting existed, so an install that predates it, or a map hand-edited to
      // something surprising, is drawn exactly as it was.
      settings.groupOrder =
        pluginCfg && pluginCfg.groupOrder === "use" ? "use" : "name";

      // The shop list is one JSON string. Absent (a library that never opened the
      // editor) reads as the four presets; an empty list is a real answer and stays
      // empty — see shopsFromJson.
      settings.shops = shopsFromJson(pluginCfg ? pluginCfg.shops : null);
      settings.icons = iconsFromJson(pluginCfg ? pluginCfg.icons : null);

      settings.showFlags = parseFlag(
        pluginCfg ? pluginCfg.showFlags : null,
        true
      );
      settings.showCoverBadge = parseFlag(
        pluginCfg ? pluginCfg.showCoverBadge : null,
        true
      );
      settings.openDetailsBlock = parseFlag(
        pluginCfg ? pluginCfg.openDetailsBlock : null,
        DETAILS_OPEN_BY_DEFAULT
      );
      settings.openEditBlock = parseFlag(
        pluginCfg ? pluginCfg.openEditBlock : null,
        EDIT_OPEN_BY_DEFAULT
      );
      settings.hidePerformers = parseFlag(
        pluginCfg ? pluginCfg.hidePerformers : null,
        HIDE_PERFORMERS_BY_DEFAULT
      );
      settings.showDisabledFields = parseFlag(
        pluginCfg ? pluginCfg.showDisabledFields : null,
        SHOW_DISABLED_FIELDS_BY_DEFAULT
      );
      // The reading half's own settings, kept as the string they arrived as. Null
      // rather than "" for a library that has none: absent is a state the reader reads
      // as "fall back to what this browser remembers", and an empty string is a value
      // it would have to special-case.
      settings.readerSettingsRaw =
        pluginCfg &&
        typeof pluginCfg.readerSettings === "string" &&
        pluginCfg.readerSettings
          ? pluginCfg.readerSettings
          : null;
      // The whole map is now known, so it is safe to write back. Set after the
      // values above, never before: a save during this handler would otherwise
      // read a map that is half old and half new.
      settings.settingsLoaded = true;
      settingsSaveRefused = false;
      emit();
    })
    .catch((e) => {
      // Keep whatever was last read; a stale enabled set beats none.
      console.error("[mangaTools] failed to fetch plugin settings:", e);
    });
}

// The read side is refreshSettings, above. This is the write side: one map built
// from the live `*` values, one configurePlugin call that replaces the whole
// map, and the two bridges the reading half saves through — which are here rather
// than in the reader because saving plugin settings means writing the whole map,
// and half of that map is this half's.
/**
 * Saves every setting at once, which is what Stash's own mutation takes.
 *
 * `configurePlugin`'s input is the plugin's **whole** settings map, so a write that
 * carried only what changed would take the rest of it with them. Everything that saves
 * anything goes through here, and here is where the whole map is built — the one place
 * that knows it.
 */
function settingsInput(): { [key: string]: unknown } {
  return {
    enabledLanguages: settings.enabledLanguages
      ? serializeEnabledLanguages(settings.enabledLanguages)
      : "",
    // An empty list serialises to "", which parses back as null ("every filter whose
    // field is on") — the same round trip enabledLanguages makes, with the opposite
    // default at the end of it: absence there means "no restriction", here it means
    // "all of them", and both are what an install that predates the setting did.
    sidebarFilters: serializeSidebarFilters(
      settings.sidebarFilters || SIDEBAR_FILTERS
    ),
    readerTakeover: settings.readerTakeover,
    physicalPages: settings.physicalPages,
    shopLinks: settings.shopLinks,
    // The whole list, one JSON string — the shape `readerSettings` already uses.
    shops: shopsToJson(settings.shops),
    // The five icons, one JSON string — `""` in a slot is a choice, so every slot
    // is written rather than the map being left sparse.
    icons: iconsToJson(settings.icons as never),
    manageChapters: settings.manageChapters,
    fields: settings.fields,
    fieldLanguage: settings.fieldLanguage,
    fieldCensorship: settings.fieldCensorship,
    fieldTranslationGroup: settings.fieldTranslationGroup,
    fieldOriginal: settings.fieldOriginal,
    coverIcon: settings.coverIcon,
    confirmUnmark: settings.confirmUnmark,
    deleteOnUnmark: settings.deleteOnUnmark,
    groupOrder: settings.groupOrder,
    showFlags: settings.showFlags,
    showCoverBadge: settings.showCoverBadge,
    openDetailsBlock: settings.openDetailsBlock,
    openEditBlock: settings.openEditBlock,
    hidePerformers: settings.hidePerformers,
    showDisabledFields: settings.showDisabledFields,
    // Absent reads as a library that has never been written to, which is what puts the
    // browser's own remembered value back in force — see readSettings in the reader.
    readerSettings: settings.readerSettingsRaw ?? "",
  };
}

export function saveSettings(): void {
  // Before the first successful read the values in force are the module defaults
  // (see the defaults above). `configurePlugin` replaces the plugin's whole input,
  // so saving then would write those defaults over the stored map — one toggle
  // resetting enabled languages, every switch and both reading profiles. Refuse,
  // and say it once: a click that silently does nothing is worse than a click that
  // says why, but the settings page calls this on every move of a slider.
  if (!settings.settingsLoaded) {
    if (!settingsSaveRefused) {
      settingsSaveRefused = true;
      console.error(
        "[mangaTools] the settings have not been read from Stash yet, so they " +
          "were not saved: writing the defaults over the stored map would reset " +
          "every setting."
      );
    }
    return;
  }

  const client = stashClient();
  if (!client) {
    console.error("[mangaTools] no Apollo client, the settings were not saved");
    return;
  }

  client
    .mutate({
      mutation: gqlDoc(
        [
          "mutation MangaToolsSettings($plugin_id: ID!, $input: Map!) {",
          "  configurePlugin(plugin_id: $plugin_id, input: $input)",
          "}",
        ].join("\n"),
        "write settings"
      ),
      variables: { plugin_id: PLUGIN_ID, input: settingsInput() },
    })
    .catch((e) => {
      console.error("[mangaTools] failed to save plugin settings:", e);
    });
}

/**
 * Writes the reading half's settings: kept here, and saved with everything else.
 *
 * The reader calls this rather than a client of its own, because saving plugin
 * settings means writing the whole map and half of that map is this half's. It is
 * applied to the answer first — so the reader's own next read sees it, with no round
 * trip in the way — and then saved.
 */
function writeReaderSettings(raw: string): void {
  if (settings.readerSettingsRaw === raw) return;

  settings.readerSettingsRaw = raw;
  saveSettings();
}

setReaderSettingsWriter(writeReaderSettings);

// These are what `refreshSettings` falls back to when the plugin config does not
// say; the live values live in core/settings.ts.

/**
 * The state each block opens in, and the defaults for the two settings that
 * decide it.
 *
 * The details one starts collapsed: that tab already has a lot on it, and the
 * heading is what says the section exists. The edit one starts open, because
 * there it is not a section of a page full of sections — it is a field, and the
 * dropdown inside it is the only way to set a language at all, so a fold that
 * starts closed would be a fold over the feature.
 *
 * Only the *initial* state, either way: a setting is about how a block opens, not
 * about whether it can be opened, so changing it does not reach into a block that
 * is already on screen. `settings.openDetailsBlock` / `settings.openEditBlock` hold the live
 * values, which `refreshSettings` overwrites from the plugin config.
 */
const DETAILS_OPEN_BY_DEFAULT = false;
const EDIT_OPEN_BY_DEFAULT = true;
/** A mark is what makes a gallery manga, so a manga gallery's edit page hides
 *  the performers field unless the reader asks for it back. See the CSS rule. */
const HIDE_PERFORMERS_BY_DEFAULT = true;

/**
 * Whether a field that is switched off is drawn by Stash instead of being hidden.
 *
 * **Off by default**, which is what this plugin has always done: a switch that arrives with a
 * new version is not the place to change what a reader already has. See the note on the row
 * itself, and `showDisabledFields` in plugin-api.ts for what it decides.
 */
const SHOW_DISABLED_FIELDS_BY_DEFAULT = false;
