/**
 * The settings registry: every key the plugin stores, with its type and default,
 * in one place (`settings.json`).
 *
 * The accessors below are the only readers of the stored map, so a default comes
 * from the registry rather than from the call site. A key absent from the JSON is
 * not a setting at all.
 *
 * @packageDocumentation
 */
import registry from "./settings.json";

type SettingType = "bool" | "string" | "enum" | "json";

interface SettingSpec {
  type: SettingType;
  default?: unknown;
  /** `enum` only: the accepted values, in the order a control should offer. */
  values?: readonly string[];
}

/** Every setting key registered in settings.json. */
export type SettingKey = keyof typeof registry.keys;

/** Every registered setting specification by key. */
export const SETTINGS = registry.keys as Record<SettingKey, SettingSpec>;

/** Registered setting keys in declaration order. */
export const SETTING_KEYS = Object.keys(registry.keys) as SettingKey[];

/**
 * The boolean spellings Stash hands back: a real boolean, or a string a person
 * may have edited. Absent or unreadable reads as the fallback.
 *
 * @param raw - The stored value
 * @param fallback - The value returned when the stored one is absent or unreadable
 * @returns The parsed boolean, or the fallback
 */
export function parseFlag(raw: unknown, fallback: boolean): boolean {
  if (raw === null || raw === undefined || raw === "") return fallback;
  if (typeof raw === "boolean") return raw;

  const text = String(raw).trim().toLowerCase();
  if (text === "true" || text === "1" || text === "yes" || text === "on") {
    return true;
  }
  if (text === "false" || text === "0" || text === "no" || text === "off") {
    return false;
  }
  return fallback;
}

/**
 * The registry default for one key, whatever its type.
 *
 * @param key - Registered setting key
 * @returns The default declared in the registry, or undefined when there is none
 */
export function settingDefault(key: SettingKey): unknown {
  return SETTINGS[key].default;
}

/**
 * The registry's boolean reader.
 *
 * @param settings - The stored settings map
 * @param key - Registered setting key
 * @returns The stored boolean, falling back to the registry default
 */
export function settingBool(
  settings: Record<string, unknown> | null | undefined,
  key: SettingKey
): boolean {
  return parseFlag(settings?.[key], settingDefault(key) === true);
}

/**
 * The stored text, trimmed; unset or blank reads as the registry default.
 *
 * @param settings - The stored settings map
 * @param key - Registered setting key
 * @returns The trimmed stored text, or the registry default
 */
export function settingText(
  settings: Record<string, unknown> | null | undefined,
  key: SettingKey
): string {
  const raw = settings?.[key];
  const text = String(raw ?? "").trim();
  if (text) return text;
  return String(settingDefault(key) ?? "");
}

/**
 * The accepted values of an enum setting, in the registry's order.
 *
 * @param key - Registered setting key
 * @returns The enum values, or an empty list for a non-enum setting
 */
export function settingValues(key: SettingKey): readonly string[] {
  return SETTINGS[key].values ?? [];
}

/**
 * Validates one raw enum value against the registry.
 *
 * @param key - Registered setting key
 * @param raw - The value to parse
 * @returns The accepted value, otherwise the registry default
 */
export function parseSettingEnum(key: SettingKey, raw: unknown): string {
  const spec = SETTINGS[key];
  const text = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (spec.values?.includes(text)) return text;
  return String(spec.default ?? text);
}

/**
 * One of the registry's enum values; anything else reads as the default.
 *
 * @param settings - The stored settings map
 * @param key - Registered setting key
 * @returns The stored enum value when accepted, otherwise the registry default
 */
export function settingEnum(
  settings: Record<string, unknown> | null | undefined,
  key: SettingKey
): string {
  return parseSettingEnum(key, settings?.[key]);
}
