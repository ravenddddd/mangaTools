/**
 * The plugin's own strings, in the reader's Stash language.
 *
 * Only text this plugin writes itself lives here. Stash's own words — field
 * names, modifier words, tag labels — come from its provider and follow the UI
 * language for free. The module keeps one locale rather than wrapping surfaces
 * in a second IntlProvider: the bridge in `core/i18n-bridge.ts` teaches it
 * Stash's locale and announces changes to React and hand-drawn surfaces.
 *
 * Catalogs are named by Stash's interface tags (`en-GB`, `zh-CN`, `zh-TW`), so
 * the reported tag is the lookup key. Untranslated locales fall back to `en-GB`
 * per key. That is the interface vocabulary, not a gallery's stored language
 * code (`zh-Hans`, `ja`), which `languages.ts` keeps canonical and never
 * rewrites here.
 *
 * Messages are ICU text formatted by Stash's react-intl when `createIntl` is
 * exposed; the plain `{name}` substitution below is the fallback.
 */
import { CATALOGS, type Locale } from "./locales";

type MessageParams = { [name: string]: string | number };

const BASE_LOCALE: Locale = "en-GB";

export const LOCALES = Object.keys(CATALOGS) as Locale[];
const BY_EXACT = new Map<string, Locale>(
  LOCALES.map((locale) => [locale, locale])
);
const BY_LOWER = new Map<string, Locale>(
  LOCALES.map((locale) => [locale.toLowerCase(), locale])
);

export const LOCALE_CHANGED_EVENT = "mangaTools:locale-changed";

/** The catalog code a tag names, or null when no catalog exists for it. */
export function canonicalLocale(tag: string | null | undefined): Locale | null {
  if (!tag) return null;
  const exact = BY_EXACT.get(tag);
  if (exact) return exact;
  const cleaned = tag.trim().replace(/_/g, "-");
  return BY_LOWER.get(cleaned.toLowerCase()) ?? null;
}

/**
 * The catalog code a tag names; `en-GB` when it names none. Exact Stash tags
 * skip normalisation, while mixed case, surrounding space and underscores fall
 * through to the lowercased lookup.
 */
export function resolveLocale(tag: string | null | undefined): Locale {
  return canonicalLocale(tag) ?? BASE_LOCALE;
}

const PLACEHOLDER = /\{([a-zA-Z0-9_]+)\}/g;

function interpolate(text: string, params?: MessageParams): string {
  if (!params) return text;
  return text.replace(PLACEHOLDER, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

function declaredLocale(): string {
  try {
    return typeof document === "undefined"
      ? BASE_LOCALE
      : String(document.documentElement?.lang || BASE_LOCALE);
  } catch {
    return BASE_LOCALE;
  }
}

let locale = declaredLocale();
let localeOverride: Locale | null = null;
const localeListeners = new Set<() => void>();

/** The language the plugin's own text is drawn in. */
export function getLocale(): string {
  return localeOverride ?? locale;
}

/**
 * Sets Stash's locale. Silent: the bridge calls this while rendering, before
 * the rest of the tree, and announces it after commit.
 */
export function setLocale(next: string): void {
  locale = next || BASE_LOCALE;
}

/** A plugin-only language override, or null to follow Stash's locale. */
export function setLocaleOverride(next: Locale | null): void {
  if (next === localeOverride) return;
  localeOverride = next;
  announceLocale();
}

/**
 * Calls the listener when the locale is announced; returns an undo.
 *
 * The bridge announces both Stash's own language changes and the first locale
 * it learns. React surfaces subscribe through `useLocale`; a surface that draws
 * itself by hand listens for `LOCALE_CHANGED_EVENT`.
 */
export function subscribeLocale(listener: () => void): () => void {
  localeListeners.add(listener);
  return () => {
    localeListeners.delete(listener);
  };
}

/** Tells every listener, and the DOM, that the locale settled. */
export function announceLocale(): void {
  for (const listener of localeListeners) listener();
  if (
    typeof window !== "undefined" &&
    typeof window.dispatchEvent === "function" &&
    typeof CustomEvent !== "undefined"
  ) {
    window.dispatchEvent(new CustomEvent(LOCALE_CHANGED_EVENT));
  }
}

/** react-intl's `IntlShape`, as far as this module needs it. */
interface IntlShapeLike {
  formatMessage(
    descriptor: { id: string; defaultMessage?: string },
    values?: MessageParams
  ): string;
}

/** react-intl's `createIntl`, when the running Stash exposes it. */
export interface IntlLibraryLike {
  createIntl?(config: {
    locale: string;
    messages: Record<string, string>;
    defaultLocale?: string;
    onError?: (error: unknown) => void;
  }): IntlShapeLike;
}

let intlOverride: IntlLibraryLike | null | undefined;
let intlShape: { locale: Locale; intl: IntlShapeLike } | null = null;

/**
 * Tests hand in the real library; the running plugin asks `PluginApi` (an
 * explicit `null` means "no library", which exercises the fallback).
 */
export function setIntlLibrary(next: IntlLibraryLike | null): void {
  intlOverride = next;
  intlShape = null;
}

function intlLibrary(): IntlLibraryLike | undefined {
  if (intlOverride !== undefined) return intlOverride ?? undefined;
  if (typeof window === "undefined") return undefined;
  const api = (
    window as Window & {
      PluginApi?: { libraries?: { Intl?: IntlLibraryLike } };
    }
  ).PluginApi;
  return api?.libraries?.Intl;
}

/** One `IntlShape` per locale; a language change rebuilds it. */
function intlFor(locale: Locale): IntlShapeLike | null {
  const library = intlLibrary();
  if (!library?.createIntl) return null;
  if (intlShape && intlShape.locale === locale) return intlShape.intl;
  try {
    const intl = library.createIntl({
      locale,
      defaultLocale: BASE_LOCALE,
      messages: CATALOGS[locale],
      // A missing argument leaves its placeholder visible; the catalog test
      // catches malformed messages, so a stack per render would only be noise.
      onError: () => {},
    });
    intlShape = { locale, intl };
    return intl;
  } catch {
    return null;
  }
}

/**
 * One of this plugin's own strings.
 *
 * The id names a message in `src/i18n/locales/*.jsonc`; a locale that has not translated
 * it reads the English one. The locale is the bridge's unless `localeTag` names
 * another — the reader passes the gallery's answer when it is drawing outside
 * the React tree.
 */
export function t(
  key: string,
  params?: MessageParams,
  localeTag?: string
): string {
  const locale = resolveLocale(localeTag ?? getLocale());
  const intl = intlFor(locale);
  if (intl) {
    try {
      return intl.formatMessage(
        { id: key, defaultMessage: CATALOGS[BASE_LOCALE][key] || key },
        params
      );
    } catch {
      // Fall through to the plain lookup.
    }
  }
  const value = CATALOGS[locale][key] || CATALOGS[BASE_LOCALE][key];
  return value ? interpolate(value, params) : key;
}

/** Stash's own formatter, captured by the bridge from its Intl provider. */
type NativeFormatter = (
  descriptor: { id: string; defaultMessage?: string },
  values?: MessageParams
) => string;

let nativeFormatter: NativeFormatter | null = null;

/** Installed by the bridge; exported so tests can drive `tn` directly. */
export function setNativeFormatter(next: NativeFormatter | null): void {
  nativeFormatter = next;
}

/**
 * Stash's own message for `id`, with the plugin's English fallback.
 *
 * The ids are Stash's, and only Stash's provider can resolve them — most
 * importantly the user's own locale overrides and the plural rules react-intl
 * carries. Without the bridge there is nothing to ask, and the fallback is the
 * only text left to show.
 */
export function tn(
  id: string,
  fallback: string = id,
  params?: MessageParams
): string {
  if (!nativeFormatter) return fallback;
  try {
    return nativeFormatter({ id, defaultMessage: fallback }, params);
  } catch {
    return fallback;
  }
}
