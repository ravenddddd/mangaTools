/**
 * Manga Tools — the custom fields this plugin owns
 *
 * Pure data plus pure functions, like languages.ts: no PluginApi, no DOM. Unit
 * tests call these directly rather than through a rendered component, which is
 * the only way to check the read and write rules on their own.
 *
 * WHY THE FIELD NAMES LIVE HERE AND NOT WITH THEIR VALUES. languages.ts holds
 * the language table, which is a table of codes and flags; the *name* of the
 * gallery field that holds one of those codes is a fact about galleries, not
 * about languages. It used to live there because there was only one field; every
 * one since would otherwise have meant another place to look.
 *
 * Four fields, and they are not four of the same thing: the language and the
 * censorship are chosen from vocabularies this plugin owns (languages.ts,
 * censorship.tsx), the mark is the presence of a key, and the translation group
 * is free text. What they share is the one thing this file is about — the names,
 * who owns them, and which keys count as ours. How each is read and displayed
 * belongs to the surface that shows it.
 *
 * Names are prefixed, because a gallery's custom fields are a shared namespace:
 * `language` on its own is a name any other plugin, or the reader, might
 * reasonably want, and nothing on the field says who put it there. These name
 * their owner, and leave room for the fields this plugin may add later.
 *
 * `plugin.mangaTools.language` is a hard contract for the stored key and for
 * every gallery already using it. It was renamed once (from a bare `language`),
 * by hand, with no compatibility branch.
 *
 * @packageDocumentation
 */
import { settings } from "./settings";
import { findCanonical, isNoLanguage, normalize } from "./languages";
import type {
  MangaToolsCustomFields,
  MangaToolsFieldName,
  MangaToolsUsualLanguage,
  MangaToolsUsualLanguageMap,
} from "./plugin-api";

/**
 * The language field. Its value is a code from LANGUAGES — see languages.ts
 * for the table and for what an unrecognised value means.
 */
export const FIELD_NAME = "plugin.mangaTools.language";

/**
 * The censorship field: whether the comic is censored or not.
 *
 * A separate field rather than a flag on the language one, because the two are
 * independent: an uncensored Japanese volume is a perfectly ordinary thing.
 *
 * Its value is one of the two censorship.tsx defines — the vocabulary and the
 * icons live there, as languages.ts holds them for the language field. Absence
 * is the third state — "not marked" — which is why the two values are not a
 * boolean: a key that is absent, a key set to "false", and a key with junk in
 * it would then all have to be told apart, and only the first is a state the
 * reader chose.
 */
export const CENSORSHIP_FIELD_NAME = "plugin.mangaTools.censorship";

/**
 * The field that makes a gallery manga: this plugin's entry point.
 *
 * Everything else this plugin does appears only on a gallery that carries it. A
 * gallery without it is a plain Stash gallery as far as the plugin is concerned —
 * the only thing it shows there is the switch that sets this.
 *
 * It is not a boolean value so much as a presence: the key being there *is* the
 * mark, and clearing it removes the key. That is the same "absent means not set"
 * shape the other two fields use for their unset state, so there is one rule
 * about absence rather than two.
 */
export const MANGA_FIELD_NAME = "plugin.mangaTools.manga";

/**
 * The translation group: who translated this comic, as free text.
 *
 * The one field here whose value is not from a table. A language is a code and a
 * censorship is one of two words, so both can be checked, listed and drawn with
 * an icon; a group's name is whatever it calls itself, and the only honest
 * treatment of that is to keep what was typed. Which also means there is nothing
 * to normalise on the way in, and no badge or icon to draw from it — see the row
 * in the details panel and the field in the edit block.
 *
 * `plugin.mangaTools.translationGroup` and not `translator`: the group is what a
 * reader files a comic under, and the name leaves room for the person later.
 */
export const TRANSLATION_GROUP_FIELD_NAME =
  "plugin.mangaTools.translationGroup";

/**
 * A gallery's translation group, or "" when it has none.
 *
 * Trimmed on the way out, not on the way in — the field is typed by hand, so a
 * value with a space on the end is what somebody typed, and the input that wrote
 * it has to be able to show that while it is being typed (see the edit block).
 * Nobody reading it wants the space, though, so the trim happens here, once, for
 * everything that displays or compares it.
 *
 * @param customFields - The gallery's custom fields map
 * @returns The trimmed group name, or "" when unset
 */
export const translationGroupOf = (customFields: unknown): string =>
  pickField(customFields, TRANSLATION_GROUP_FIELD_NAME).trim();

/**
 * A group name reduced to the key it is stored under: trimmed, case-folded.
 *
 * The one spelling of "these two names are the same group" — sameTranslationGroup
 * asks it of both sides — and the key the rules below count under, so a lookup
 * and a comparison can never disagree about which galleries are one group.
 *
 * @param name - A group name, or any value read from the field
 * @returns The trimmed, case-folded group key
 */
export const groupKey = (name: unknown): string =>
  String(name ?? "")
    .trim()
    .toLowerCase();

/**
 * Whether two group names are the same one, which is a question about case only.
 *
 * @param a - First group name
 * @param b - Second group name
 * @returns true when both names reduce to the same group key
 */
export const sameTranslationGroup = (a: unknown, b: unknown): boolean =>
  groupKey(a) === groupKey(b);

/**
 * The language a translation group's galleries usually carry, or null when there
 * is no answer. Null covers no store or group, no recognised language, and a tie.
 * Unknown codes do not count: a suggestion only offers languages this plugin can
 * name. Counted uncached from the supplied store, including the edited gallery.
 * For several groups call {@link usualLanguagesOf} once.
 *
 * @param galleries - The gallery store, or null when it has not loaded
 * @param group - Translation group name to look up
 * @returns The group's usual language, or null when there is none
 */
export const usualLanguageFor = (
  galleries: Map<string, unknown> | null,
  group: string
): MangaToolsUsualLanguage | null => {
  const key = groupKey(group);
  return key ? usualLanguagesOf(galleries)[key] || null : null;
};

/**
 * The same answer for every group at once, keyed by groupKey.
 *
 * One walk of the store rather than one per group, because the edit block asks
 * about every group it offers: a dropdown of two dozen names would otherwise walk
 * a few thousand galleries two dozen times, once per keystroke in the field. The
 * answer for a single group is the map's, not a second rule about counting — see
 * usualLanguageFor above, which is a lookup into this.
 *
 * A group whose galleries give no majority is simply absent from the map, and so
 * is one whose galleries carry a language this plugin cannot name. Absence is the
 * whole of the "nothing to say" state, so a caller that gets undefined has nothing
 * to draw rather than something to interpret.
 *
 * @param galleries - The gallery store, or null when it has not loaded
 * @returns Map of group key to usual language, omitting groups with no answer
 */
export const usualLanguagesOf = (
  galleries: Map<string, unknown> | null
): MangaToolsUsualLanguageMap => {
  // A prototype-free object: group names are free text and may be keys such as
  // "__proto__" or "constructor".
  const out = Object.create(null) as MangaToolsUsualLanguageMap;
  if (!galleries) return out;

  // Counted per key, and the language is normalised before it is counted, so two
  // spellings of one language come out as one answer rather than a tie. The outer
  // map is prototype-free because group names are free text; language codes come
  // from the fixed table and are safe as plain keys.
  const counts = Object.create(null) as {
    [key: string]: { [code: string]: number };
  };
  galleries.forEach((fields) => {
    const key = groupKey(translationGroupOf(fields));
    if (!key) return;

    const code = findCanonical(normalize(pickField(fields, FIELD_NAME)));
    if (!code) return;

    if (!counts[key]) counts[key] = {};
    const byLanguage = counts[key];
    byLanguage[code] = (byLanguage[code] || 0) + 1;
  });

  for (const key of Object.keys(counts)) {
    const usual = majorityOf(counts[key]);
    if (usual) out[key] = usual;
  }

  return out;
};

/**
 * The most-carried language in a tally, or null when there is no majority.
 *
 * Two languages with the same count are a tie, and a tie is not a majority:
 * picking either would be inventing a fact, so this answers nothing. Split out
 * because it is the whole of the rule and the only part of it worth reading — an
 * empty tally (every gallery abstained) lands here too.
 */
function majorityOf(counts: {
  [code: string]: number;
}): MangaToolsUsualLanguage | null {
  let best = "";
  let count = 0;
  let tied = false;
  for (const code of Object.keys(counts)) {
    if (counts[code] > count) {
      best = code;
      count = counts[code];
      tied = false;
    } else if (counts[code] === count) {
      tied = true;
    }
  }

  return best && !tied ? { code: best, count: count } : null;
}

/** The value written when a gallery is marked. Presence is what is read. */
export const MANGA_VALUE = "true";

/**
 * Whether a gallery's custom fields mark it as manga.
 *
 * Any non-empty value counts. The alternative — only the exact string "true" —
 * would mean a key someone set by hand to "yes" leaves the gallery looking
 * unflagged while its custom fields plainly show otherwise, and the mark is
 * meant to be readable at a glance rather than parsed.
 *
 * @param customFields - The gallery's custom fields map
 * @returns true when the manga mark is present
 */
export const isManga = (customFields: unknown): boolean =>
  pickField(customFields, MANGA_FIELD_NAME) !== "";

/**
 * The field that declares a gallery the original text (nothing was translated).
 *
 * A presence field like the manga mark. It stays separate from the translation
 * group because free-text group names cannot be distinguished from a sentinel
 * value. Language remains independent: an original is usually Japanese, but
 * nothing here assumes it.
 */
export const ORIGINAL_FIELD_NAME = "plugin.mangaTools.original";

/**
 * The value written when the original is declared. Presence is what is read.
 *
 * The mark's own string, because a presence field is written with one value and
 * there is no reason for two spellings of yes.
 */
export const ORIGINAL_VALUE = MANGA_VALUE;

/**
 * Whether a gallery's custom fields declare it the original text.
 *
 * @param customFields - The gallery's custom fields map
 * @returns true when the original mark is present
 */
export const isOriginal = (customFields: unknown): boolean =>
  pickField(customFields, ORIGINAL_FIELD_NAME) !== "";

/**
 * Whether a gallery is the original — the mark, **or a language that is not one**.
 *
 * "No linguistic content" means there was nothing to translate, which is the whole of
 * what the raw mark says, so the two are one answer, and this is the one spelling of
 * it. The field itself is written when that language is chosen (see the edit page's
 * writeLanguage), so this differs from isOriginal only for a gallery whose language
 * was set some other way — by hand, or by a version that predates the rule — and what
 * it buys there is a mark that agrees with the value instead of a disabled control
 * reading "not original" beside a language that says otherwise.
 *
 * @param customFields - The gallery's custom fields map
 * @returns true when the original mark is present or the language is "no linguistic content"
 */
export const isRaw = (customFields: unknown): boolean =>
  isOriginal(customFields) || isNoLanguage(pickField(customFields, FIELD_NAME));

/**
 * Whether physical pages are in effect. Physical page identity is mandatory;
 * taking over Stash's lightbox is the remaining gate because an occurrence grid
 * beside Stash's deduplicated lightbox is the state this guards against.
 *
 * @returns true when the reader takeover is enabled
 */
export const physicalPageMode = (): boolean => settings.readerTakeover === true;

/**
 * Where this plugin keeps a gallery's chapters.
 *
 * A JSON string — the only shape a custom field can hold: Stash rejects arrays
 * and objects outright (`getSQLValueFromCustomFieldInput` in
 * `pkg/sqlite/custom_fields.go`). What is inside it is `chapters.ts` in the reader
 * half, which is the only thing that knows the shape. This half does write the
 * field, but only ever with a string it was handed (`writeChapters`): it never
 * looks inside one, which is what keeps the format the reader's.
 *
 * Not one of the fields above: those are *attributes of a gallery* that Stash
 * draws rows for. This is this plugin's own record of where a chapter starts —
 * a fact Stash keeps too (its `GalleryChapter.image_index`) and keeps in the only
 * way it can, as a position in the order the images happen to be in. See the note
 * on the reader's chapters.ts for why this plugin keeps identity instead.
 */
export const CHAPTER_FIELD_NAME = "plugin.mangaTools.chapters";

/**
 * Whether one of the four fields is enabled in the plugin settings.
 * The `fields` master switch gates all four; each also has its own switch.
 *
 * @param field - The field to check
 * @returns true when the field and the master switch are both on
 */
export const fieldShowing = (field: MangaToolsFieldName): boolean => {
  if (!settings.fields) return false;
  if (field === "language") return settings.fieldLanguage;
  if (field === "censorship") return settings.fieldCensorship;
  if (field === "translationGroup") return settings.fieldTranslationGroup;

  return settings.fieldOriginal;
};

/** The settings whose changes can hide a sidebar filter */
export const FIELD_VISIBILITY_KEYS = [
  "fields",
  "fieldLanguage",
  "fieldCensorship",
  "fieldTranslationGroup",
  "fieldOriginal",
] as const;

/**
 * The four filters the sidebar's selection setting names, in the fields' own order.
 *
 * The mark is deliberately not one of them: it is not a field of this plugin but
 * what makes a gallery one, so its section is drawn whatever this setting says —
 * see `features/filters/sidebar-filter.tsx`.
 */
export const SIDEBAR_FILTERS = [
  "language",
  "censorship",
  "translationGroup",
  "original",
] as const;

/**
 * Filters currently hidden because their field, or the fields switch, is off.
 *
 * @returns Names of the currently hidden filters
 */
export const hiddenSidebarFilters = (): string[] =>
  SIDEBAR_FILTERS.filter((name) => !fieldShowing(name));

/**
 * Selected filters with every currently hidden filter written back as checked.
 *
 * @param selected - Currently selected filter names
 * @returns The selected names plus every currently hidden filter
 */
export const mergeHiddenSidebarFilters = (
  selected: Iterable<string>
): Set<string> => new Set([...selected, ...hiddenSidebarFilters()]);

/**
 * The one stored value that is not a filter name: what "none of them" is written as.
 *
 * Needed because **absent and empty are different answers here** — absent means
 * "every filter whose field is on", which is what an install that predates this
 * setting did, and "none" is a choice a reader can make. Without this, unticking all
 * four wrote "", which parsed back as absent, and the four came straight back: the
 * format could say "all" but not "none". The names it could collide with are the
 * four filters' own, so any other token is unambiguous.
 */
const SIDEBAR_FILTERS_NONE = "none";

/**
 * Parses the stored `sidebarFilters` setting — a comma-separated list of filter
 * names, e.g. "language,translationGroup" — into a Set.
 *
 * Three answers, not two: null for an unset value (every filter whose field is on),
 * an **empty** Set for `"none"`, and the names for a selection. Only the four names
 * above survive, so a hand-edited value cannot invent a filter, and duplicates
 * collapse to one entry; a list that parses to nothing is read as `"none"` too,
 * since a value that names no filter can only mean that.
 *
 * @param raw - The stored `sidebarFilters` value
 * @returns The parsed names, an empty Set for "none", or null when unset
 */
export const parseSidebarFilters = (raw: unknown): Set<string> | null => {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (s === "") return null;
  if (s === SIDEBAR_FILTERS_NONE) return new Set<string>();

  const out = new Set<string>();
  s.split(",").forEach((piece) => {
    const name = piece.trim();
    if ((SIDEBAR_FILTERS as readonly string[]).includes(name)) out.add(name);
  });

  return out;
};

/**
 * The inverse of parseSidebarFilters, ordered so any writer produces the same value
 * — and writing the sentinel rather than "" when there is nothing to write, or the
 * round trip would turn "none" into "all".
 *
 * @param names - Selected filter names
 * @returns The comma-separated stored value, or "none" when empty
 */
export const serializeSidebarFilters = (names: Iterable<string>): string => {
  const all = Array.from(names).sort();
  return all.length ? all.join(",") : SIDEBAR_FILTERS_NONE;
};

/**
 * Whether a sidebar filter is offered: its field is drawn, **and** the reader has
 * not taken that filter off the sidebar.
 *
 * Two questions, and the first is not decoration: a filter for a field this plugin
 * does not manage has nothing to ask about. That is also why the sidebar simply
 * does not draw it rather than drawing it greyed — nothing in Stash's sidebar is
 * drawn disabled, and the reader's own answer to "why is it missing" is one screen
 * away, in the settings, where both switches are visible at once.
 *
 * A filter whose field is off is **not remembered**: turning a field off writes
 * its filter back as checked, so turning the field on again brings the filter
 * back at its default (on) rather than at whatever it was before. That is the
 * decision, not an oversight — a filter that cannot be seen cannot be chosen,
 * and a hidden checkbox that silently keeps a state is worse than one that starts
 * from the default.
 *
 * @param field - The field whose filter is checked
 * @returns true when the field is drawn and the reader has not hidden its filter
 */
export const filterShowing = (field: MangaToolsFieldName): boolean =>
  fieldShowing(field) &&
  (settings.sidebarFilters === null || settings.sidebarFilters.has(field));

/**
 * Whether any of the four is drawn.
 *
 * The question a block *made of* the fields asks before drawing itself: with all
 * four turned off there is nothing for it to hold, and an empty fold with a heading
 * over it is worse than no fold at all. It is not the same question as `settings.fields`,
 * which is the master switch — one field left on is enough for the block to be
 * worth drawing.
 *
 * @returns true when at least one of the four fields is drawn
 */
export const anyFieldShowing = (): boolean =>
  fieldShowing("language") ||
  fieldShowing("censorship") ||
  fieldShowing("translationGroup") ||
  fieldShowing("original");

/** Every custom-field key this plugin owns, in canonical spelling. */
export const OWN_FIELD_NAMES = [
  FIELD_NAME,
  CENSORSHIP_FIELD_NAME,
  MANGA_FIELD_NAME,
  TRANSLATION_GROUP_FIELD_NAME,
  ORIGINAL_FIELD_NAME,
  // Recognised but never drawn: no row, no sidebar section, no bulk entry.
  // What it means is the reader half's business — a key of this plugin's must
  // not be left behind in Stash's own custom-field rows either way.
  CHAPTER_FIELD_NAME,
] as const;

/**
 * Which of this plugin's fields a custom-field key names, or "" for any other.
 *
 * One list asked by everything that recognises a key, so adding a field is a
 * one-line change. The canonical name is returned so callers can compare against
 * it instead of maintaining a second vocabulary. It covers names only: the bulk
 * rows, sidebar sections and panels are written per field.
 *
 * @param key - A custom-field key, in any spelling
 * @returns The canonical field name, or "" when the key is not one of ours
 */
export const ownField = (key: unknown): string => {
  const k = String(key ?? "")
    .trim()
    .toLowerCase();
  if (k === "") return "";

  for (let i = 0; i < OWN_FIELD_NAMES.length; i++) {
    if (OWN_FIELD_NAMES[i].toLowerCase() === k) return OWN_FIELD_NAMES[i];
  }
  return "";
};

/**
 * Whether a key names one of this plugin's fields, in any spelling.
 *
 * @param key - A custom-field key, in any spelling
 * @returns true when the key names one of this plugin's fields
 */
export const isOwnField = (key: unknown): boolean => ownField(key) !== "";

/**
 * The keys to remove when a gallery stops being manga.
 *
 * Unmarking takes this plugin's fields with it, because a gallery it no longer
 * manages should not be left carrying half its data — values that nothing
 * displays and nothing explains. Which is a decision about *this* plugin's fields
 * rather than about absence, so it is a list of names rather than a sweep.
 *
 * The spelling matters. The API removes by exact key, so a removal naming the
 * canonical form would leave a key that had drifted in case behind — and the
 * gallery would keep showing a language it was supposed to have forgotten. The
 * canonical name is the fallback for a gallery that somehow has none of them,
 * which is the state an unmark can still be issued from.
 *
 * @param customFields - The gallery's current custom fields map
 * @returns The keys to remove from the gallery
 */
export const fieldsToClear = (customFields: unknown): string[] => {
  const map = (customFields || {}) as MangaToolsCustomFields;
  if (!map || typeof map !== "object") return [MANGA_FIELD_NAME];

  const keys = Object.keys(map).filter((key) => isOwnField(key));
  const mine = keys.length ? keys : [MANGA_FIELD_NAME];

  // **The mark always goes**, because that is what unmarking means. The rest go with it
  // only when the reader has asked for that: a plugin that took their language off the
  // gallery while the setting said not to would be destroying values it had just
  // promised to keep.
  return settings.deleteOnUnmark
    ? mine
    : mine.filter((key) => ownField(key) === MANGA_FIELD_NAME);
};

/**
 * All fields to clear when a gallery's current map is unknown.
 *
 * @returns Every own field name, or only the manga mark when deleteOnUnmark is off
 */
export const allFieldsToClear = (): string[] =>
  settings.deleteOnUnmark ? [...OWN_FIELD_NAMES] : [MANGA_FIELD_NAME];

/**
 * A copy of a custom_fields map with every one of this plugin's fields removed
 * (the input is not mutated).
 *
 * The other half of fieldsToClear, and the reason both exist: unmarking has to
 * say the same thing twice — once as the keys the server should delete
 * (`remove:`), and once as the map Stash's edit form should be holding, because
 * the map a Save sends back is the *whole* of the custom fields. Written out by
 * hand the second one is a loop that reassigns a working value, which reads like
 * it might be wrong until it is checked; this is that loop, said once.
 *
 * @param customFields - The gallery's current custom fields map
 * @returns A copy of the map with this plugin's fields removed
 */
export const clearFields = (customFields: unknown): MangaToolsCustomFields => {
  let next = (customFields || {}) as MangaToolsCustomFields;
  if (!next || typeof next !== "object") next = {};

  fieldsToClear(next).forEach((name) => {
    next = setField(next, name, "");
  });

  return next;
};

/**
 * Reads a named field out of a custom_fields map. The name is matched
 * case-insensitively, and the stored spelling is what comes back out of the map.
 *
 * @param customFields - The gallery's custom fields map
 * @param name - The field key to read
 * @returns "" when there is no such field, or it holds nothing
 */
export const pickField = (customFields: unknown, name: string): string => {
  if (!customFields || typeof customFields !== "object") return "";

  const map = customFields as MangaToolsCustomFields;
  const key = name.toLowerCase();
  const keys = Object.keys(map);
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === key) {
      const v = map[keys[i]];
      if (v === null || v === undefined) return "";
      return String(v);
    }
  }
  return "";
};

/**
 * Writes a named field into a copy of a custom_fields map (the input is not
 * mutated). An empty value removes every case variant of the key — matching the
 * delete semantics of Stash's native CustomFieldInput.
 *
 * The key is written in the canonical spelling whatever variant was there
 * before, so a key that has drifted in case is corrected by the next write.
 *
 * @param customFields - The gallery's current custom fields map
 * @param name - The field key to write, in canonical spelling
 * @param value - The value to write; empty removes the key
 * @returns A copy of the map with the field written or removed
 */
export const setField = (
  customFields: unknown,
  name: string,
  value: string
): MangaToolsCustomFields => {
  const next = Object.assign({}, customFields || {}) as MangaToolsCustomFields;
  const key = name.toLowerCase();
  Object.keys(next).forEach((k) => {
    if (k.toLowerCase() === key) delete next[k];
  });
  if (value) next[name] = value;
  return next;
};
