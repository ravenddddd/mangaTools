/**
 * The plugin's own strings, in the reader's Stash language.
 *
 * Only the strings this plugin writes itself live here. Everything else it puts on
 * screen comes from Stash's own messages — the field label, the modifier words, a
 * tag's wording, the search placeholder — and follows the UI language for free,
 * because those ids are resolved by Stash's own provider.
 *
 * WHY A LOOKUP RATHER THAN A NESTED PROVIDER. The usual way to do this in a plugin
 * is to wrap its components in a second `IntlProvider` holding these catalogs,
 * because Stash's provider only knows its own ids. This plugin does not need that:
 * the module keeps one locale for the whole plugin, and every caller asks `t()`.
 * The tools half's React tree is taught that locale by the bridge in
 * `core/i18n-bridge.ts`, which also repaints the DOM surfaces the reader draws by
 * hand.
 *
 * **THE CATALOGS ARE NAMED BY STASH'S OWN INTERFACE TAGS.** Stash reports one of
 * its locales — `en-GB`, `en-US`, `zh-CN`, `zh-TW`, `ja-JP` — and the file names
 * here are those tags, so the reported tag *is* the lookup key. There is no alias
 * table and no subtag-dropping: both existed because the catalogs were named by
 * *script* (`zh-Hans`, `zh-Hant`) while the tag names a *region*, and a map from
 * one vocabulary to the other was only ever a translation of our own file names.
 * `en-US` and every language this plugin has not been translated into read
 * `en-GB`, which is the same role `en-GB` plays inside Stash itself.
 *
 * That vocabulary is the **interface** language, and it is not the one in a
 * gallery's custom field: a stored language is a canonical code (`zh-Hans`,
 * `ja`), and `languages.ts` deliberately maps no aliases on it, so a value this
 * plugin did not write shows up as unrecognised rather than being rewritten.
 *
 * The catalog is chosen per key, not per file: a locale that translates three of
 * these strings keeps English for the rest rather than showing ids. Messages are
 * ICU text and are formatted by Stash's own react-intl when it exposes
 * `createIntl`; the plain `{name}` substitution below is the degradation path for
 * a Stash that does not.
 */
import { CATALOGS } from "./catalogs";

/** Message id -> text, per locale. `en-GB` is the one every id must exist in. */
type MangaToolsCatalog = { [id: string]: string };

type MessageParams = { [name: string]: string | number };

const BASE_LOCALE = "en-GB";

export const LOCALE_CHANGED_EVENT = "mangaTools:locale-changed";

/** Every catalog, by tag. For the test that checks they agree on keys. */
export function catalogs(): { [locale: string]: MangaToolsCatalog } {
  return CATALOGS;
}

/**
 * The catalog code a tag names, ignoring an underscore separator; `en-GB` when
 * it names none.
 *
 * Stash reports its codes exactly; a stored setting or a hand edit may not. The
 * exact lookup is the common path.
 */
export function resolveLocale(tag: string | null | undefined): string {
  const normalized = String(tag || "").replace("_", "-");
  return CATALOGS[normalized] ? normalized : BASE_LOCALE;
}

/**
 * The catalog to read a locale from.
 *
 * The names are Stash's own codes, so there is nothing to map: a language
 * without a catalog, and the empty value before the interface has reported one,
 * reads English.
 */
export function catalogFor(
  locale: string | null | undefined
): MangaToolsCatalog {
  return CATALOGS[resolveLocale(locale)];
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
const localeListeners = new Set<(locale: string) => void>();

/** The language the plugin's own text is drawn in. */
export function getLocale(): string {
  return locale;
}

/**
 * Sets the locale the plugin reads. Silent: the bridge calls this while
 * rendering, before the rest of the tree, and announces it after commit.
 */
export function setLocale(next: string): void {
  locale = next || BASE_LOCALE;
}

/**
 * Calls the listener when the locale is announced; returns an undo.
 *
 * The bridge announces both Stash's own language changes and the first locale
 * it learns. React surfaces subscribe through `useLocale`; a surface that draws
 * itself by hand listens for `LOCALE_CHANGED_EVENT`.
 */
export function subscribeLocale(
  listener: (locale: string) => void
): () => void {
  localeListeners.add(listener);
  return () => {
    localeListeners.delete(listener);
  };
}

/** Tells every listener, and the DOM, that the locale settled. */
export function announceLocale(): void {
  for (const listener of localeListeners) listener(locale);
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
let intlShape: { locale: string; intl: IntlShapeLike } | null = null;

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
function intlFor(tag: string): IntlShapeLike | null {
  const library = intlLibrary();
  if (!library?.createIntl) return null;
  const resolved = resolveLocale(tag);
  if (intlShape?.locale === resolved) return intlShape.intl;
  try {
    const intl = library.createIntl({
      locale: resolved,
      defaultLocale: BASE_LOCALE,
      messages: CATALOGS[resolved],
      // A missing argument leaves its placeholder visible; the catalog test
      // catches malformed messages, so a stack per render would only be noise.
      onError: () => {},
    });
    intlShape = { locale: resolved, intl };
    return intl;
  } catch {
    return null;
  }
}

/**
 * One of this plugin's own strings.
 *
 * The id names a message in `src/i18n/*.json`; a locale that has not translated
 * it reads the English one. The locale is the bridge's unless `localeTag` names
 * another — the reader passes the gallery's answer when it is drawing outside
 * the React tree.
 */
export function t(
  key: string,
  params?: MessageParams,
  localeTag?: string
): string {
  const tag = localeTag ?? getLocale();
  const intl = intlFor(tag);
  if (intl) {
    try {
      return intl.formatMessage(
        { id: key, defaultMessage: CATALOGS[BASE_LOCALE][key] ?? key },
        params
      );
    } catch {
      // Fall through to the plain lookup.
    }
  }
  const value = catalogFor(tag)[key] ?? CATALOGS[BASE_LOCALE][key];
  return typeof value === "string" ? interpolate(value, params) : key;
}

/**
 * The same lookup from a bare locale, for the reader's explicit calls.
 *
 * The reader draws outside React — it is DOM work beside Stash's carousel — so
 * it carries the locale in its own state. A null locale reads English rather
 * than the bridge's, which is what its callers have always meant.
 */
export function stringFor(
  localeTag: string | null | undefined,
  id: string
): string {
  return t(id, undefined, localeTag || BASE_LOCALE);
}

/**
 * One of this plugin's own strings with its `{n}` filled in.
 *
 * The catalogs are a lookup rather than a formatter, and nothing in either half
 * needed a number *inside* a string until the reader had to name a chapter that has
 * no name: a numbered name and "Chapter 6" put the number in a different place, so the
 * whole string has to come from the catalog. One token with one replacement, rather
 * than a placeholder syntax with no translator to serve.
 *
 * Shared rather than written twice, because the two things that name a chapter —
 * the header's menu and the progress bar's bubble — must not be able to disagree
 * about what an unnamed one is called.
 */
export function numbered(
  localeTag: string | null | undefined,
  id: string,
  n: number
): string {
  return t(id, { n }, localeTag || BASE_LOCALE);
}
