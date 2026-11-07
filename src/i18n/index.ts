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
 * every component here already has `intl` in hand, and the module already asks
 * Stash for its messages the same way (see `message` in filter-model.ts), so
 * one more lookup beside it is smaller than a provider — and it has one fewer way
 * to go wrong, since a component rendered outside such a wrapper would silently
 * show the fallback text instead of its translation.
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
 * these strings keeps English for the rest rather than showing ids.
 */
import { NS } from "../core/languages";
import enGB from "./en-GB.json";
import zhCN from "./zh-CN.json";
import zhTW from "./zh-TW.json";
import type { MangaToolsIntl } from "../core/plugin-api";

/** Message id -> text, per locale. `en-GB` is the one every id must exist in. */
type MangaToolsCatalog = { [id: string]: string };

const BASE_LOCALE = "en-GB";

const CATALOGS: { [locale: string]: MangaToolsCatalog } = {
  [BASE_LOCALE]: enGB,
  "zh-CN": zhCN,
  "zh-TW": zhTW,
};

/** Every catalog, by tag. For the test that checks they agree on keys. */
export function catalogs(): { [locale: string]: MangaToolsCatalog } {
  return CATALOGS;
}

/**
 * The catalog to read a locale from.
 *
 * The names are Stash's own codes, so there is nothing to map: a language
 * without a catalog, and the empty value before the interface has reported one,
 * reads English. `_` is tolerated as a separator because a tag copied from
 * somewhere else may use it; nothing else is.
 */
export function catalogFor(locale: string): MangaToolsCatalog {
  const tag = String(locale || "").replace("_", "-");
  return CATALOGS[tag] || CATALOGS[BASE_LOCALE];
}

/**
 * One of this plugin's own strings, in the reader's language.
 *
 * The id names a message in `src/i18n/*.json`; a locale that has not
 * translated it reads the English one.
 */
export function t(intl: MangaToolsIntl, id: string): string {
  return stringFor(intl.locale, id);
}

/**
 * The same lookup from a bare locale, for the half that has no `intl` to hand.
 *
 * The reader draws outside React — it is DOM work beside Stash's carousel — so
 * what it has is the locale Stash's configuration reports, not the object the
 * tools half's components are rendered with. Two entry points, one lookup: the
 * alternative was a second catalog table for three strings, which is how the two
 * halves came to disagree about which Chinese a Taiwanese reader gets.
 */
export function stringFor(
  locale: string | null | undefined,
  id: string
): string {
  return catalogFor(locale ?? "")[id] ?? CATALOGS[BASE_LOCALE][id] ?? id;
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
  locale: string | null | undefined,
  id: string,
  n: number
): string {
  return stringFor(locale, id).replace("{n}", String(n));
}

// Published on the namespace alongside the rest of the plugin's pure logic, so
// tests can exercise the fallback chain without rendering anything.
NS.t = t;
NS.stringFor = stringFor;
NS.catalogFor = catalogFor;
NS.catalogs = catalogs;
