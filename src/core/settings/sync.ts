/**
 * Reading and writing the plugin's settings in Stash's configuration.
 *
 * Kept separate from the gallery store: the settings page, the reader's own
 * settings write and the startup refresh all need this, and none of them needs
 * the gallery map. The live values themselves are in `state.ts`; the raw map,
 * read and serialized write queue are in `transport.ts`.
 *
 * A write applies its change to the live object first — so the UI and the reader
 * answer at once — records the raw keys as pending, and lets the queue perform
 * the read-modify-write. When the server answers, or refuses, the keys owned by
 * that write are rolled back (on failure) or released (on success); a newer
 * click that already owns a key is left alone.
 *
 * @packageDocumentation
 */
import {
  parseEnabledLanguages,
  serializeEnabledLanguages,
} from "../fields/languages";
import {
  FIELD_VISIBILITY_KEYS,
  SIDEBAR_FILTERS,
  hiddenSidebarFilters,
  mergeHiddenSidebarFilters,
  parseSidebarFilters,
  serializeSidebarFilters,
} from "../fields";
import {
  parseReaderTakeover,
  settings,
  type SettingsPatch,
  type WritableSettings,
} from "./state";
import {
  applyReaderSettingsPatch,
  parseReaderSettings,
  serializeReaderSettings,
  type MangaReaderSettings,
} from "./reader";
import { emit } from "../store/events";
import { shopsFromJson, shopsToJson } from "@/features/shops/shop-model";
import { iconsFromJson, iconsToJson } from "@/features/icons/icon-model";
import { canonicalLocale, setLocaleOverride, t } from "@/i18n";
import { toast } from "@/ui/toast";
import {
  pluginSettingsSnapshot,
  readPluginSettings,
  settingsWritesSettled,
  subscribePluginSettings,
  writePluginSettings,
  type PluginConfig,
} from "./transport";
import {
  SETTINGS,
  SETTING_KEYS,
  settingBool,
  settingEnum,
  settingText,
  type SettingKey,
} from "./registry";

/** Whether the refusal has already been said — it is one line, not one per click. */
let settingsSaveRefused = false;

/** Reads one stored key into its live value, taking defaults from the registry. */
function readKey(key: SettingKey, config: PluginConfig): unknown {
  switch (key) {
    case "enabledLanguages":
      return parseEnabledLanguages(settingText(config, key));
    case "sidebarFilters":
      return parseSidebarFilters(settingText(config, key));
    case "shops":
      return shopsFromJson(config[key]);
    case "icons":
      return iconsFromJson(config[key]);
    case "readerSettings":
      return parseReaderSettings(config[key]);
    case "readerTakeover":
      return parseReaderTakeover(config[key]);
    case "uiLocale":
      return canonicalLocale(settingText(config, key)) ?? "";
  }

  const type = SETTINGS[key].type;
  if (type === "bool") return settingBool(config, key);
  if (type === "enum") return settingEnum(config, key);
  return settingText(config, key);
}

/**
 * The stored key of every write still in flight, mapped to the token that owns
 * it. A newer click replacing a key's token owns its rollback; the older write
 * can no longer clear it.
 */
const pending = new Map<SettingKey, number>();
let nextToken = 0;

/** The raw values last projected onto the live object, per stored key. */
const projected: PluginConfig = {};

/** Applies the stored plugin-only interface language to the i18n module. */
function applyUiLocale(): void {
  setLocaleOverride(canonicalLocale(settings.uiLocale));
}

/** Projects changed stored keys onto the live object, leaving pending keys alone. */
function projectSnapshot(): void {
  const raw = pluginSettingsSnapshot();
  if (!raw) return;

  const first = !settings.settingsLoaded;
  let changed = first;
  let localeChanged = false;
  for (const rawKey of SETTING_KEYS) {
    if (pending.has(rawKey)) continue;
    if (rawKey in projected && Object.is(projected[rawKey], raw[rawKey])) {
      continue;
    }
    projected[rawKey] = raw[rawKey];
    (settings as unknown as Record<string, unknown>)[rawKey] = readKey(
      rawKey,
      raw
    );
    if (rawKey === "uiLocale") localeChanged = true;
    changed = true;
  }
  settings.settingsLoaded = true;
  settingsSaveRefused = false;
  if (localeChanged) applyUiLocale();
  if (changed) emit();
}

subscribePluginSettings(projectSnapshot);

let settingsRefresh: Promise<void> | null = null;
let settingsReadInFlight = false;
let settingsRefreshAgain = false;

/**
 * Refetches the plugin settings and updates the live values.
 *
 * Runs on startup and when the page path changes. It waits for the write queue
 * first: a read that started before a pending write would otherwise publish the
 * old map over the change the reader just made. Calls made before the read starts
 * share it; a call that arrives while the read is in flight schedules one more
 * pass after it, so the newer change is not lost.
 */
export function refreshSettings(): void {
  if (settingsRefresh) {
    if (settingsReadInFlight) settingsRefreshAgain = true;
    return;
  }
  settingsRefresh = (async () => {
    try {
      do {
        settingsRefreshAgain = false;
        await settingsWritesSettled();
        settingsReadInFlight = true;
        await readPluginSettings(true);
        settingsReadInFlight = false;
      } while (settingsRefreshAgain);
    } catch (e: unknown) {
      // Keep whatever was last read; a stale answer beats none.
      console.error("[mangaTools] failed to fetch plugin settings:", e);
    } finally {
      settingsRefresh = null;
      settingsReadInFlight = false;
    }
  })();
}

/** The stored value of one live setting, in the form Stash keeps. */
function rawValueOf(key: keyof WritableSettings): unknown {
  switch (key) {
    case "enabledLanguages":
      return settings.enabledLanguages
        ? serializeEnabledLanguages(settings.enabledLanguages)
        : "";
    case "sidebarFilters":
      return serializeSidebarFilters(
        settings.sidebarFilters || SIDEBAR_FILTERS
      );
    case "shops":
      return shopsToJson(settings.shops);
    case "icons":
      return iconsToJson(settings.icons);
    case "readerSettings":
      return serializeReaderSettings(settings.readerSettings);
    default:
      return settings[key];
  }
}

/**
 * Saves a patch of the plugin settings.
 *
 * The patch is applied to the live object and announced at once, then written
 * through the serialized queue: the queue reads the current map fresh, merges
 * the patch into it, and sends the whole result to `configurePlugin`. That is
 * what keeps two overlapping writes — and changes made in another tab — from
 * dropping each other's keys.
 *
 * Failure is handled here — owned keys are rolled back, the failure is reported
 * and the promise still settles — so callers have no rejection to catch.
 *
 * @param patch - The settings to change and their new values.
 * @returns A promise that resolves once the write has settled
 */
export function saveSettings(patch: SettingsPatch): Promise<void> {
  const keys = Object.keys(patch) as Array<keyof WritableSettings>;
  if (keys.length === 0) return Promise.resolve();

  // Before the first successful read the live values are module defaults.
  // `configurePlugin` replaces the plugin's whole input, so saving then would
  // write those defaults over the stored map — refuse without changing anything.
  if (!settings.settingsLoaded) {
    if (!settingsSaveRefused) {
      settingsSaveRefused = true;
      console.error(
        "[mangaTools] the settings have not been read from Stash yet, so they " +
          "were not saved: writing the defaults over the stored map would reset " +
          "every setting."
      );
    }
    return Promise.resolve();
  }

  Object.assign(settings, patch);
  if (keys.includes("uiLocale")) applyUiLocale();

  if (
    keys.some((key) =>
      (FIELD_VISIBILITY_KEYS as readonly string[]).includes(key)
    ) &&
    settings.sidebarFilters !== null
  ) {
    const hidden = hiddenSidebarFilters();
    if (hidden.some((name) => !settings.sidebarFilters!.has(name))) {
      settings.sidebarFilters = mergeHiddenSidebarFilters(
        settings.sidebarFilters
      );
      keys.push("sidebarFilters");
    }
  }

  const rawPatch: { [key: string]: unknown } = {};
  for (const key of keys) rawPatch[key] = rawValueOf(key);

  const token = ++nextToken;
  const rawKeys = Object.keys(rawPatch) as SettingKey[];
  for (const rawKey of rawKeys) pending.set(rawKey, token);
  emit();

  return writePluginSettings(rawPatch).then(
    () => {
      const freed = clearPending(rawKeys, token);
      for (const rawKey of freed) projected[rawKey] = rawPatch[rawKey];
    },
    (e: unknown) => {
      restoreKeys(clearPending(rawKeys, token));
      emit();
      toast(t("mangaTools.settings.common.saveFailed"), "danger");
      console.error("[mangaTools] failed to save plugin settings:", e);
    }
  );
}

/** Releases the keys still owned by a write token, and names the ones freed. */
function clearPending(keys: SettingKey[], token: number): SettingKey[] {
  const freed: SettingKey[] = [];
  for (const key of keys) {
    if (pending.get(key) !== token) continue;
    pending.delete(key);
    freed.push(key);
  }
  return freed;
}

/** Puts the named live values back to what the stored map says. */
function restoreKeys(keys: SettingKey[]): void {
  if (keys.length === 0) return;

  const raw = pluginSettingsSnapshot() ?? {};
  for (const rawKey of keys) {
    projected[rawKey] = raw[rawKey];
    (settings as unknown as Record<string, unknown>)[rawKey] = readKey(
      rawKey,
      raw
    );
  }
  if (keys.includes("uiLocale")) applyUiLocale();
}

/**
 * Applies a partial change to the active reading mode and saves the whole table.
 *
 * The live state updates at once through `saveSettings`, so the next read sees the
 * change before the round trip and a failed write rolls back like any other setting.
 *
 * @param next - The partial reader settings change to apply.
 */
export function saveReaderSettings(next: Partial<MangaReaderSettings>): void {
  const current = settings.readerSettings;
  const updated = applyReaderSettingsPatch(current, next);
  if (updated === current) return;
  void saveSettings({ readerSettings: updated });
}
