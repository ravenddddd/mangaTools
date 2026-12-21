/**
 * Reading and writing the plugin's settings in Stash's configuration.
 *
 * Kept separate from the gallery store: the settings page, the reader's own
 * settings write and the startup refresh all need this, and none of them needs
 * the gallery map. The live values themselves are in `core/settings.ts`; the
 * raw map, read and serialized write queue are in `core/plugin-settings.ts`.
 *
 * A write applies its change to the live object first — so the UI and the reader
 * answer at once — records the raw keys as pending, and lets the queue perform
 * the read-modify-write. When the server answers, or refuses, the keys owned by
 * that write are rolled back (on failure) or released (on success); a newer
 * click that already owns a key is left alone.
 */
import { parseEnabledLanguages, serializeEnabledLanguages } from "./languages";
import {
  SIDEBAR_FILTERS,
  parseSidebarFilters,
  serializeSidebarFilters,
} from "./fields";
import {
  settings,
  type SettingsPatch,
  type WritableSettings,
} from "./settings";
import { setReaderSettingsWriter } from "./reader-settings-bridge";
import { emit } from "./events";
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
} from "./plugin-settings";
import {
  SETTINGS,
  SETTING_KEYS,
  settingBool,
  settingEnum,
  settingText,
  type SettingKey,
} from "./settings-registry";

/** Whether the refusal has already been said — it is one line, not one per click. */
let settingsSaveRefused = false;

/** The one stored key whose live name differs from its stored name. */
const RENAMED: Array<[SettingKey, keyof WritableSettings]> = [
  ["readerSettings", "readerSettingsRaw"],
];
const LIVE_OF = new Map<SettingKey, keyof WritableSettings>(RENAMED);
const RAW_OF = new Map<keyof WritableSettings, SettingKey>(
  RENAMED.map(([raw, live]) => [live, raw])
);
const liveKeyOf = (key: SettingKey): keyof WritableSettings =>
  LIVE_OF.get(key) ?? (key as keyof WritableSettings);
const rawKeyOf = (key: keyof WritableSettings): SettingKey =>
  RAW_OF.get(key) ?? (key as SettingKey);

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
    case "readerSettings": {
      const raw = config[key];
      return typeof raw === "string" && raw ? raw : null;
    }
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
    const liveKey = liveKeyOf(rawKey);
    (settings as unknown as Record<string, unknown>)[liveKey] = readKey(
      rawKey,
      raw
    );
    if (liveKey === "uiLocale") localeChanged = true;
    changed = true;
  }
  settings.settingsLoaded = true;
  settingsSaveRefused = false;
  if (localeChanged) applyUiLocale();
  if (changed) emit();
}

subscribePluginSettings(projectSnapshot);

/**
 * Refetches the plugin settings and updates the live values.
 *
 * Runs on startup and on every navigation. It waits for the write queue first:
 * a read that started before a pending write would otherwise publish the old
 * map over the change the reader just made.
 */
export function refreshSettings(): void {
  void settingsWritesSettled()
    .then(() => readPluginSettings(true))
    .catch((e: unknown) => {
      // Keep whatever was last read; a stale answer beats none.
      console.error("[mangaTools] failed to fetch plugin settings:", e);
    });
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
    case "readerSettingsRaw":
      return settings.readerSettingsRaw ?? "";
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
 */
export function saveSettings(patch: SettingsPatch): Promise<void> {
  const keys = Object.keys(patch) as Array<keyof WritableSettings>;
  if (keys.length === 0) return Promise.resolve();

  Object.assign(settings, patch);
  if (keys.includes("uiLocale")) applyUiLocale();
  const rawPatch: { [key: string]: unknown } = {};
  for (const key of keys) rawPatch[rawKeyOf(key)] = rawValueOf(key);

  const token = ++nextToken;
  const rawKeys = Object.keys(rawPatch) as SettingKey[];
  for (const rawKey of rawKeys) pending.set(rawKey, token);
  emit();

  // Before the first successful read the live values are module defaults.
  // `configurePlugin` replaces the plugin's whole input, so saving then would
  // write those defaults over the stored map — refuse, and say it once.
  if (!settings.settingsLoaded) {
    if (!settingsSaveRefused) {
      settingsSaveRefused = true;
      console.error(
        "[mangaTools] the settings have not been read from Stash yet, so they " +
          "were not saved: writing the defaults over the stored map would reset " +
          "every setting."
      );
    }
    clearPending(rawKeys, token);
    return Promise.resolve();
  }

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
    (settings as unknown as Record<string, unknown>)[liveKeyOf(rawKey)] =
      readKey(rawKey, raw);
  }
  if (keys.some((key) => liveKeyOf(key) === "uiLocale")) applyUiLocale();
}

/**
 * Writes the reading half's settings: kept here, and saved with everything else.
 *
 * Applied to the live object at once — so the reader's own next read sees it,
 * with no round trip in the way — and then saved like any other patch.
 */
function writeReaderSettings(raw: string): void {
  if (settings.readerSettingsRaw === raw) return;
  void saveSettings({ readerSettingsRaw: raw });
}

setReaderSettingsWriter(writeReaderSettings);
