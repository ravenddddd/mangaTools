/**
 * Manga Tools — language table
 *
 * Pure data plus pure functions. No dependency on PluginApi, no DOM.
 *
 * It is a plain module: the tools half imports these functions directly, and
 * the tests import the module rather than reaching inside a bundle through a
 * global object.
 *
 * The approach mirrors how Stash handles performer nationality:
 *   store a canonical code → look up a localised name when rendering →
 *   fall back to showing the raw value
 * (see ui/v2.5/src/utils/country.ts and CountryLabel.tsx in the Stash repo)
 *
 * Two things differ from nationality:
 *   1. Values are only ever written by this plugin's own dropdown, so the table
 *      holds canonical codes only — there is no alias mapping. If a value ever
 *      does not match, it surfaces as a grey "unrecognised" chip rather than
 *      being silently corrected.
 *   2. Languages have no flag, so each one is paired with a **regional flag**
 *      (a flag-icons alpha-2 *country* code). That mapping is lossy — a language
 *      is not a country. See the per-entry notes below.
 *
 * @packageDocumentation
 */
import { t } from "@/i18n";
import type {
  MangaToolsDescription,
  MangaToolsDisplayNames,
  MangaToolsDisplayNamesCtor,
  MangaToolsLanguage,
  MangaToolsOption,
} from "../plugin-api";

/**
 * Canonical code → { flag }
 *
 * Codes follow ISO 639-1. Chinese needs a simplified/traditional distinction,
 * so it uses BCP 47 script subtags (zh-Hans / zh-Hant) — ISO 639-1 alone
 * cannot express that, which is the other way this differs from nationality.
 *
 * This object is the plugin's entire opinionated vocabulary, and it is short on
 * purpose: which languages the dropdown offers, and nothing else. The names are
 * not here — they come from Intl.DisplayNames, so they follow Stash's UI
 * language and cover every locale the engine knows rather than the four this
 * table used to carry. See name.
 *
 * `flag` is an alpha-2 **country** code for flag-icons, not a language code.
 * The language-to-country relation is many-to-one; each entry picks the most
 * common country and that one line can be changed if you disagree. Watch out
 * for the easy mistakes: Vietnam is `vn`, not `vi` (that one is the US Virgin
 * Islands).
 *
 * @returns The language entry for the given canonical code
 */
export const LANGUAGES: { [code: string]: MangaToolsLanguage } = {
  ja: { flag: "jp" },
  "zh-Hans": { flag: "cn" },
  "zh-Hant": { flag: "tw" },
  en: { flag: "gb" },
  ko: { flag: "kr" },
  es: { flag: "es" },
  fr: { flag: "fr" },
  de: { flag: "de" },
  it: { flag: "it" },
  pt: { flag: "pt" },
  ru: { flag: "ru" },
  th: { flag: "th" },
  vi: { flag: "vn" },
  id: { flag: "id" },

  // **The one entry that is not a language of somewhere.** `zxx` is ISO 639-2's
  // "no linguistic content" — a CG collection, an art book, anything with no text of
  // its own to be in a language — and it is a *value* of this field like any other:
  // a gallery carrying it is marked deliberately, which is the difference between it
  // and an empty field. What it says is that the language question does not apply,
  // and the plugin acts on that: see isNoLanguage.
  //
  // No flag, because there is no country to draw one of; the mark drawn in a flag's
  // place is in features/fields/language.tsx. The name is not here either — Intl.DisplayNames knows
  // this code, so it reads "No linguistic content" / "无语言内容" / 言語的内容なし
  // without a string of ours.
  zxx: { flag: null },
};

/**
 * The code for "no linguistic content", named once.
 *
 * Asked about in five places — the two editors that set a language, and the three
 * that draw one — so it is written down here rather than spelled out in each.
 */
export const NO_LANGUAGE = "zxx";

/**
 * Whether a stored value resolves to `zxx` ("no linguistic content").
 * Unrecognised values are shown as unknown, not hidden; only `zxx` counts as
 * no language for the no-language mark and the raw/original rule.
 *
 * @param raw - The stored custom-field value to test.
 * @returns Whether the value resolves to `zxx`
 */
export const isNoLanguage = (raw: unknown): boolean =>
  findCanonical(normalize(raw)) === NO_LANGUAGE;

/**
 * UI language to fall back to when a name is not available in the requested one.
 *
 * It is no longer a key into a table of ours — there is no name table any more.
 * It is the second entry in the locale list handed to Intl.DisplayNames, which
 * is what keeps the fallback honest: given only the requested locale, an engine
 * that does not know it resolves silently against the *runtime's* default
 * locale, i.e. the browser's, which is a different thing from Stash's UI
 * language and would be invisible if it happened.
 *
 * The grey background used for unrecognised values lives in mangaTools.css
 * under .is-unknown, not here.
 */
export const FALLBACK_LOCALE = "en";

/**
 * One constructed Intl.DisplayNames per locale.
 *
 * Held at module scope because the dropdown asks for all 14 names on every
 * render, and constructing a formatter is by far the expensive part of that.
 */
const displayNamesCache = new Map<string, MangaToolsDisplayNames | null>();

/**
 * One collator per locale, kept for the same reason as the formatters above:
 * these are built per render, not once.
 */
const collatorCache = new Map<string, Intl.Collator>();

/**
 * A collator for a UI locale, for ordering the dropdown's options.
 *
 * Unlike Intl.DisplayNames this needs no availability check — Collator predates
 * ES5 and every engine Stash runs in has it. The only way it can fail is a tag
 * the engine considers malformed, which the try/catch turns into the fallback
 * locale rather than an exception in the middle of a render. Stash supports
 * user-supplied custom locales, so an unusual tag is not hypothetical.
 *
 * @param locale - The UI locale tag to build the collator for.
 * @returns A cached collator for the locale, falling back to English for a malformed tag
 */
export function collatorFor(locale: string): Intl.Collator {
  const cached = collatorCache.get(locale);
  if (cached) return cached;

  let collator: Intl.Collator;
  try {
    collator = new Intl.Collator(locale);
  } catch {
    collator = new Intl.Collator(FALLBACK_LOCALE);
  }
  collatorCache.set(locale, collator);
  return collator;
}

/**
 * Builds an Intl.DisplayNames, or returns null if the engine rejects the list.
 *
 * Any malformed entry makes the whole list invalid — a valid fallback beside it
 * does not rescue it — so the fallback has to be requested on its own. That is
 * what the second call is for. Stash supports user-supplied custom locales
 * (App.tsx fetches "customlocales"), and one of those could carry a tag the
 * engine does not accept.
 */
function buildDisplayNames(
  ctor: MangaToolsDisplayNamesCtor,
  locales: string[]
): MangaToolsDisplayNames | null {
  try {
    return new ctor(locales, { type: "language" });
  } catch {
    return null;
  }
}

/**
 * Intl.DisplayNames for a UI locale, or null when the engine has none.
 *
 * The constructor is looked up through a cast rather than read off a lib type:
 * DisplayNames landed in ES2021 and this project compiles against ES2019, and
 * raising the target to get it would drop the downleveling safety net for
 * everything else in the bundle. Declaring the shape we use is the same
 * approach taken for ApolloLink in plugin-api.ts.
 *
 * Absent before Chrome 81 / Firefox 86 / Safari 14.1. Old enough to ignore, but
 * not old enough to crash on: name degrades to the raw code instead.
 */
function displayNamesFor(locale: string): MangaToolsDisplayNames | null {
  const cached = displayNamesCache.get(locale);
  if (cached !== undefined) return cached;
  const ctor = (
    Intl as unknown as { DisplayNames?: MangaToolsDisplayNamesCtor }
  ).DisplayNames;

  const names =
    typeof ctor === "function"
      ? buildDisplayNames(ctor, [locale, FALLBACK_LOCALE]) ||
        buildDisplayNames(ctor, [FALLBACK_LOCALE])
      : null;
  displayNamesCache.set(locale, names);
  return names;
}

/** A locale tag's name in its own language, or the tag when unavailable.
 *
 * @param code - The locale tag to name.
 * @returns The locale's name in its own language, or the tag itself when unavailable
 */
export function localeName(code: string): string {
  return displayNamesFor(code)?.of(code) || code;
}

/**
 * Case-insensitive lookup in LANGUAGES. Returns the canonical key, or "" if
 * nothing matches.
 *
 * @param code - The language code to look up.
 * @returns The canonical code, or "" when nothing matches
 */
export const findCanonical = (code?: string | null): string => {
  if (!code) return "";
  const lower = String(code).trim().toLowerCase();
  if (lower === "") return "";
  const keys = Object.keys(LANGUAGES);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === lower) return keys[i];
  }
  return "";
};

/**
 * Normalises a stored value into a canonical code.
 *
 * Only leading/trailing whitespace and letter case are tolerated. Anything
 * that matches no language is returned as-is (trimmed) and described as
 * unknown — the plugin does not guess intent, and does not quietly rewrite
 * your library.
 *
 * @param raw - The stored value to normalise.
 * @returns The canonical code, the trimmed raw value when unrecognised, or "" when empty
 */
export const normalize = (raw: unknown): string => {
  if (raw === null || raw === undefined) return "";
  const s = String(raw).trim();
  if (s === "") return "";

  return findCanonical(s) || s;
};

/**
 * Localised name for a language, given a code in any spelling normalize accepts.
 *
 * Still mirrors Stash's getCountryByISO — look the name up by UI locale, fall
 * back to English, return the code unchanged if it is not recognised — but the
 * names now come from Intl.DisplayNames rather than from a table here, so the
 * coverage is every locale the engine's CLDR has instead of the four this file
 * used to list. The locale is react-intl's, which Stash sets from
 * Configuration.interface.language, so the names follow the Stash UI language
 * and never the browser's.
 *
 * Three things it deliberately does not do:
 *
 *   - It does not let the engine choose the language. displayNamesFor explains
 *     why the fallback locale is passed explicitly.
 *   - It does not use DisplayNames to decide whether a value is *known*.
 *     Recognition is findCanonical's job and only codes in our own list count;
 *     the platform happily resolves alpha-3 spellings like "chi" and "jpn" that
 *     this plugin treats as unrecognised data.
 *   - It does not invent a name for an unknown value, or hide a failure behind
 *     English: an engine without DisplayNames yields the raw code, which is the
 *     same thing the plugin shows for a value no table recognises.
 *
 * @param code - The language code to name.
 * @param locale - The UI locale for the name, or null/undefined for the fallback.
 * @returns The localised name, or the code when the engine cannot name it
 */
export const name = (code: unknown, locale?: string | null): string => {
  // Go through normalize rather than findCanonical directly, so that
  // case-insensitive matches resolve to the canonical code; anything that
  // does not match comes back as the code itself.
  const normalized = normalize(code);
  const canonical = findCanonical(normalized);
  if (!canonical) {
    return normalized;
  }

  const names = displayNamesFor(locale || FALLBACK_LOCALE);

  // of() echoes a code it cannot resolve, so the fallback here covers
  // implementations that return undefined instead of echoing.
  const named = names ? names.of(canonical) || canonical : canonical;
  if (named !== canonical) return named;

  // **The engine could not name it** — either it has no DisplayNames at all, or its
  // CLDR has no entry for this code. `zxx` is in CLDR but not in every engine's copy
  // of it: browsers trim theirs, and one that cannot name it hands the code back,
  // which is not a name in anybody's language.
  //
  // So the one code this plugin gives a meaning of its own gets a name of its own too,
  // from the catalogs. Every other code keeps the rule above and its own code back —
  // an unrecognised value is still shown as the data it is, and English is still never
  // invented for anything (see the note on this function).
  if (canonical !== NO_LANGUAGE) return canonical;

  return (
    t(
      "mangaTools.fields.language.noLanguage",
      undefined,
      locale || FALLBACK_LOCALE
    ) || "No language"
  );
};

/**
 * Describes a language value for rendering. Takes the raw value stored in the
 * custom field.
 *
 * Returns null for an empty value, and a description whose `flag` is null for a
 * value the table does not recognise — the shape itself is MangaToolsDescription
 * in plugin-api.ts.
 *
 * @param raw - The stored custom-field value to describe.
 * @param locale - The UI locale for the name, or null/undefined for the fallback.
 * @returns The description, or null for an empty value
 */
export const describe = (
  raw: unknown,
  locale?: string | null
): MangaToolsDescription | null => {
  const code = normalize(raw);
  if (code === "") return null;

  const canonical = findCanonical(code);
  if (canonical) {
    return {
      code: canonical,
      flag: LANGUAGES[canonical].flag,
      name: name(canonical, locale),
      known: true,
    };
  }

  // Unknown value: no flag to show, so the raw code is displayed as-is.
  return { code: code, flag: null, name: code, known: false };
};

/**
 * Options for the dropdown, ordered by the name the reader will actually see.
 *
 * There used to be a hand-written order here — ja, zh-Hans, zh-Hant, en, ko, …
 * th, vi, id — which is the author's languages first, then European ones, then
 * the rest. That is a judgement about which languages matter, and nothing needs
 * one: the dropdown is searchable, and the enabled-languages setting usually
 * shortens it anyway.
 *
 * Sorting by the displayed name needs a collator rather than the default
 * comparison. Ordering by code point is arbitrary for Thai, Chinese and
 * Japanese, and would look like no order at all to those readers. The cost is
 * that the order follows the UI language, which is the intent.
 *
 * `label` is the localised name; the flag is rendered separately by the caller
 * from `option.flag` (flag-icons draws with CSS, so it cannot go inside a
 * plain-text label).
 *
 * @param locale - The UI locale to name and order the options by.
 * @returns The options ordered by displayed name, with the no-language option last
 */
export const languageOptions = (locale?: string | null): MangaToolsOption[] => {
  const uiLocale = locale || FALLBACK_LOCALE;
  const collator = collatorFor(uiLocale);

  const optionFor = (code: string): MangaToolsOption => ({
    value: code,
    label: name(code, uiLocale),
    flag: LANGUAGES[code].flag,
  });

  // **"No language" is appended rather than sorted in.** By its name it is an
  // ordinary option and the collator would drop it among the languages — in Chinese
  // under 无, in English under N — where it reads as one more language of somewhere.
  // It is the one value that is not a place, so it keeps the same place in the list
  // whatever the interface language is: a thing to find at the end rather than a
  // thing to scan past.
  const languages = Object.keys(LANGUAGES).filter(
    (code) => code !== NO_LANGUAGE
  );

  return languages
    .map(optionFor)
    .sort((a, b) => collator.compare(a.label, b.label))
    .concat([optionFor(NO_LANGUAGE)]);
};

/**
 * Parses the stored `enabledLanguages` setting — a comma-separated string of
 * canonical codes, e.g. "ja,en,zh-Hans" — into a Set. Returns null for an
 * empty/unset value, which means "no restriction".
 *
 * Only canonical codes survive: anything that does not resolve through
 * findCanonical is dropped, so a hand-edited value can never corrupt the list,
 * and duplicates collapse to one entry.
 *
 * @param raw - The stored setting value.
 * @returns The canonical codes, or null for an empty/unset value
 */
export const parseEnabledLanguages = (raw: unknown): Set<string> | null => {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (s === "") return null;

  const out = new Set<string>();
  s.split(",").forEach((piece) => {
    const canonical = findCanonical(piece.trim());
    if (canonical) out.add(canonical);
  });

  return out.size ? out : null;
};

/**
 * Serialises a set of enabled codes back into the stored string form — the
 * inverse of parseEnabledLanguages. An empty set serialises to "", which parses
 * back to null ("all").
 *
 * Ordered by code, deliberately not by the name the reader sees: the stored
 * value has to come out the same whoever writes it, and languageOptions' order
 * follows the UI language now. Code order is stable and still readable
 * ("de,en,ja").
 *
 * @param codes - The enabled canonical language codes.
 * @returns The comma-separated codes in code order, or "" for an empty set
 */
export const serializeEnabledLanguages = (codes: Iterable<string>): string =>
  Array.from(codes).sort().join(",");
