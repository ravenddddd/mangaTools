/**
 * Type declarations for the surfaces this plugin reaches into, plus the one
 * accessor it uses to get hold of them.
 *
 * This used to be a `.d.ts` of ambient globals, which is what the official
 * Stash plugin example does. It became a real module when the plugin gained a
 * bundler (esbuild — see build.mjs): once `import`/`export` are available,
 * a module is strictly better than a global script. The types below are
 * exported and imported by name, so a typo in a type name is a compile error
 * instead of an accidental reference to some other global, and `interface
 * Window` has to say `declare global` because it is no longer implicitly global.
 *
 * Only the parts actually used are declared. Widening this to the full Stash
 * UI plugin API is possible but pointless: an inaccurate declaration is worse
 * than none, since it would type-check code that fails at runtime.
 */
import type {
  ComponentType,
  ReactElement,
  ReactNode,
  ReactPortal,
} from "react";

/** One entry of the language table in languages.ts */
export interface MangaToolsLanguage {
  /**
   * flag-icons alpha-2 *country* code, not a language code.
   *
   * null for the one entry that is not a place — "no linguistic content", which has
   * no country to draw a flag of. Where a language draws a flag this plugin draws
   * its own mark for it instead. See NS.NO_LANGUAGE.
   */
  flag: string | null;
}

/**
 * The slice of Intl.DisplayNames this plugin uses.
 *
 * Declared here rather than taken from lib.dom because DisplayNames is ES2021
 * and this project compiles against ES2019 — raising the target to reach it
 * would remove the downleveling safety net for the rest of the bundle. See
 * displayNamesFor in languages.ts, which looks the constructor up at runtime
 * and treats its absence as a normal case.
 */
export interface MangaToolsDisplayNames {
  /** Echoes the code back when it cannot resolve it */
  of(code: string): string | undefined;
}

/** Its constructor. The locale list is ordered by preference. */
export interface MangaToolsDisplayNamesCtor {
  new (
    locales: string[],
    options: { type: "language" }
  ): MangaToolsDisplayNames;
}

/** Result of MangaTools.describe() */
export interface MangaToolsDescription {
  code: string;
  /** null for values the table does not recognise */
  flag: string | null;
  name: string;
  known: boolean;
}

/** One dropdown option from MangaTools.languageOptions() */
export interface MangaToolsOption {
  value: string;
  label: string;
  flag: string | null;
}

/** Result of MangaTools.usualLanguageFor() */
export interface MangaToolsUsualLanguage {
  /** A canonical code from LANGUAGES — the same vocabulary the dropdown offers */
  code: string;
  /** How many of the group's galleries carry it: the evidence, for a tooltip */
  count: number;
}

/**
 * Result of MangaTools.usualLanguagesOf(): one entry per group that has something
 * to say, keyed by groupKey. A group with no majority is absent rather than
 * present-and-null.
 */
export interface MangaToolsUsualLanguageMap {
  [key: string]: MangaToolsUsualLanguage;
}

/**
 * A gallery's custom_fields, as Stash's GraphQL Map scalar gives it: string keys,
 * arbitrary values. This plugin only ever writes strings, but it does not get to
 * decide what is already in there.
 */
export interface MangaToolsCustomFields {
  [key: string]: unknown;
}

/** The namespace languages.ts and fields.ts publish on window.MangaTools */
/**
 * The four attributes this plugin manages, named as the surfaces that draw them call
 * them — not as the fields, which is a question about keys rather than about anything
 * anyone looks at. See fieldShowing.
 */
export type MangaToolsFieldName =
  | "language"
  | "censorship"
  | "translationGroup"
  | "original";

/**
 * What MangaTools.diag() answers: the inputs the route and mount guards read.
 *
 * Every field is a *reading*, not a conclusion about whether something is wrong —
 * a path that disagrees with the URL, a listener that never registered, a mount
 * point React has dropped out of the document. See diag in gallery/diag.ts for
 * what each one means and which failure it names.
 */
export interface MangaToolsDiagnostics {
  /** The browser's own path — the address bar Stash's routes live in */
  url: string;
  /** The path the plugin's guards answer with (pathNow) */
  path: string;
  /** What `stash:location` last announced, which may be older than url */
  rememberedPath: string;
  galleryContext: boolean;
  galleryId: string;
  /** Whether the tools half's start() has run */
  started: boolean;
  /** Whether it managed to subscribe to `stash:location` */
  locationListener: boolean;
  /** Whether Stash offers that event at all */
  eventApi: boolean;
  /** How many times the bulk dialog's rows have rendered */
  bulkRenders: number;
  /** Whether the bulk dialog's anchor — the row they mount beside — is on the page */
  bulkAnchor: boolean;
  /** Per mount point: "attached", "detached" (React dropped the node), or "none" */
  hosts: [string, string][];
}

export interface MangaToolsNamespace {
  LANGUAGES: { [code: string]: MangaToolsLanguage };
  FALLBACK_LOCALE: string;

  /**
   * The code for "no linguistic content" — the one language value that is not a
   * language. See languages.ts, and isNoLanguage below for what may be done with it.
   */
  NO_LANGUAGE: string;

  /** Whether a stored value is that one, and nothing else. */
  isNoLanguage(raw: unknown): boolean;

  /** The language field's name. See fields.ts. */
  FIELD_NAME: string;
  /** The censorship field's name. See fields.ts. */
  CENSORSHIP_FIELD_NAME: string;
  /** The field that makes a gallery manga — this plugin's entry point. */
  MANGA_FIELD_NAME: string;
  /** The value written when a gallery is marked. Presence is what is read. */
  MANGA_VALUE: string;
  /** Whether a gallery's custom fields mark it as manga. */
  isManga(customFields: unknown): boolean;
  /** The translation group field's name — free text. See fields.ts. */
  TRANSLATION_GROUP_FIELD_NAME: string;
  /**
   * The field that declares a gallery the original text. Its own field rather
   * than a value of the group's: a state cannot be told from a group's name.
   */
  ORIGINAL_FIELD_NAME: string;
  /** The value written when the original is declared. Presence is what is read. */
  ORIGINAL_VALUE: string;
  /** Whether a gallery's custom fields declare it the original text. */
  isOriginal(customFields: unknown): boolean;

  /** Whether a gallery is the original: that mark, or a language that is not one. */
  isRaw(customFields: unknown): boolean;
  /**
   * Whether this plugin's store says a gallery is manga — null before it has
   * answered. See the note where it is defined in the tools half.
   */
  markedInStore(galleryId: string | null | undefined): boolean | null;
  /** Runs a function whenever the store is refreshed; returns the way to stop. */
  watchStore(fn: () => void): () => void;
  /**
   * Whether a mutation's operation name makes the store refresh. Published for
   * the smoke test: a live query count cannot tell a rejection from a settings
   * write from a gallery save without getting noisy.
   */
  refreshesStoreAfter(name: string | null): boolean;
  /**
   * Whether a mutation's operation name is an image deletion, which changes the
   * files a gallery's physical grid was built from.
   */
  forgetsGridAfter(name: string | null): boolean;
  /**
   * The reading half's own settings, as the JSON string they are stored as — or null
   * before Stash has answered with the plugin's configuration.
   *
   * **They live with the library, not with the browser.** They used to be this
   * browser's alone, beside the lightbox options they sit next to; they are the same
   * on every browser now, which is a departure from Stash's own lightbox options and a
   * deliberate one — see the README. What the browser still holds is the *old* value,
   * which is what a library that has never been written to falls back on.
   */
  readerSettingsRaw: string | null;
  /**
   * Writes the reading half's settings — the whole of them, as one JSON string.
   *
   * Through the tools half rather than straight through a client of its own: saving
   * plugin settings means writing the plugin's *whole* settings map, and half of that
   * map belongs to the managing half. One place that knows the whole of it, and the
   * reader is not it.
   */
  writeReaderSettings(raw: string): void;
  /**
   * Runs `fn` when the plugin's settings are re-read, and returns the way to stop.
   *
   * Fires on any change to the plugin's state rather than only on these settings,
   * because it is the same notification as the store's: cheap, and the reader's own
   * answer costs it one comparison.
   */
  watchReaderSettings(fn: () => void): () => void;
  /**
   * Where this plugin keeps a gallery's chapters — a JSON string, read and
   * written by the reader half's chapters.ts and by nothing else.
   */
  CHAPTER_FIELD_NAME: string;
  /** A gallery's translation group, trimmed, or "" when it has none. */
  translationGroupOf(customFields: unknown): string;
  /** Whether two group names are the same one: trimmed, case-insensitively. */
  sameTranslationGroup(a: unknown, b: unknown): boolean;
  /** A group name reduced to the key the maps below are keyed by. */
  groupKey(name: unknown): string;
  /**
   * The language a translation group's galleries usually carry, or null when
   * there is nothing to offer — see fields.ts for what null covers.
   */
  usualLanguageFor(
    galleries: Map<string, unknown> | null,
    group: string
  ): MangaToolsUsualLanguage | null;
  /**
   * The same answer for every group at once, by groupKey, in one walk of the
   * store. Prefer this when asking about more than one group.
   */
  usualLanguagesOf(
    galleries: Map<string, unknown> | null
  ): MangaToolsUsualLanguageMap;
  /**
   * Every translation group the library holds, by name, sorted.
   *
   * The sidebar's group filter offers these rather than a free-text box, the same
   * way the language filter offers the languages — and from the same store, which
   * is why this is a function on the namespace rather than the section reaching
   * into a map it has no business holding. A group that no gallery carries any
   * more is not in it; the filter keeps such a value visible from the *filter*
   * instead, see visibleOptions.
   */
  translationGroups(locale?: string): string[];
  /**
   * The same names ordered by how many marked galleries carry each, most first,
   * ties in the locale's collation.
   *
   * The edit form's list uses this when the reader has asked for it
   * (`groupOrder`); the count is the store's own, so it is over the marked
   * gallery set and nothing else. One walk, like translationGroups.
   */
  translationGroupsByUse(locale?: string): string[];
  /**
   * The ordering rules themselves, on names the caller has: the reader's collation,
   * and most-used-first with collation for ties. Published for the smoke test —
   * the fixture's two names cannot tell a collation from a code-unit sort.
   */
  orderGroupNames(names: string[], locale?: string): string[];
  orderGroupNamesByUse(
    names: string[],
    tally: { [name: string]: number },
    locale?: string
  ): string[];
  /**
   * Which of this plugin's fields a key names — the canonical name, or "" for a
   * key that is not ours. The one list every recogniser asks.
   */
  ownField(key: unknown): string;
  /** Whether a key names one of this plugin's fields, in any spelling. */
  isOwnField(key: unknown): boolean;
  /** The keys to remove when a gallery stops being manga, by their own spelling. */
  fieldsToClear(customFields: unknown): string[];
  /** A copy of a custom_fields map holding none of this plugin's fields. */
  clearFields(customFields: unknown): MangaToolsCustomFields;
  /**
   * The arguments the library-wide clear task is given — see clearTaskArgs in
   * clear-fields.tsx, and mangaToolsTasks.js, which reads them.
   */
  clearTaskArgs(fields: string[], dryRun: boolean): Record<string, string>;
  /** The task's `name` in the manifest, which is how Stash looks it up. */
  CLEAR_FIELDS_TASK: string;
  /** The fields that task's dialog offers, in its own order. */
  CLEARABLE_FIELDS: string[];
  /** The one query the dialog asks for the galleries carrying each field — see scanQuery. */
  clearFieldsScanQuery(): string;
  /** The per-field counts and the union, out of its answer — see scanFrom. */
  clearFieldsScanFrom(data: unknown): {
    counts: Record<string, number>;
    total: number;
  };
  /** The values the censorship field takes, in cycle order. See censorship.tsx. */
  CENSORSHIP_VALUES: string[];
  /** A stored censorship value as one of CENSORSHIP_VALUES, or "" for anything else. */
  normalizeCensorship(raw: unknown): string;
  /**
   * The icon definition for a censorship state, or null when this Stash's
   * FontAwesome has no such name. See censorship.tsx.
   */
  /**
   * The five icons the reader chose, by slot (`mark`, `raw`, `cooked`,
   * `censored`, `uncensored`). One string each — a Font Awesome name
   * (`regular:` for the outlined set) or an uploaded SVG as a data URI; `""` means
   * the slot draws nothing.
   */
  icons: { [slot: string]: string };
  /** The flat list of slot names, for the dialog and the tests. */
  ICON_SLOTS: string[];
  /** The settings row that opens the icons dialog. */
  iconsSetting: unknown;
  /** The icons dialog, rendered only while it is open. */
  iconsDialog: unknown;
  /** One JSON string as the five slots; absent or unreadable reads as defaults. */
  iconsFromJson(raw: unknown): { [slot: string]: string };
  /** The five slots as the settings store them — every slot written. */
  iconsToJson(icons: { [slot: string]: string }): string;
  /** What a library that never opened the dialog gets. */
  DEFAULT_ICONS: { [slot: string]: string };
  /** A value split into its Font Awesome style and name, or null. */
  parseChoice(value: string): { style: string; name: string } | null;
  /** Whether a value is an uploaded SVG. */
  isUpload(value: string): boolean;
  /** One slot's icon as drawn; published for the smoke test. */
  slotIcon: unknown;
  /** One value drawn, for the same. */
  iconView: unknown;
  /** The plugin's own word for a censorship state, for a tooltip or a label. */
  censorshipLabel(intl: MangaToolsIntl, value: string): string;

  /** Reads a named field out of a custom_fields map, case-insensitively. */
  pickField(customFields: unknown, name: string): string;
  /** Writes a named field into a copy of the map. "" removes it. */
  setField(
    customFields: unknown,
    name: string,
    value: string
  ): MangaToolsCustomFields;

  /**
   * Writes a gallery's chapters into this plugin's own field, quietly, through the
   * same mutation the mark uses and with the same refresh after it. The caller
   * serialises — the shape belongs to the reader half — and this rejects when
   * nothing could be sent. Published by the tools half; the reader half calls it
   * through the namespace and does without the button when it is not there.
   */
  writeChapters(galleryId: string, json: string): Promise<void>;

  /**
   * The physical page plan: Stash's page count, with the files divided into it.
   * Published by physical-grid.ts for the smoke test.
   */
  physicalPagePlan(
    imageCount: number,
    perPage: number,
    fileCount: number
  ): { pages: number; perPage: number };
  /**
   * One physical page's first and last numbers for the "N–M of T" line, by
   * Stash's own arithmetic. Published for the smoke test.
   */
  physicalIndexRange(
    page: number,
    perPage: number,
    total: number
  ): { first: number; last: number };
  /** That line's text, formatted through react-intl when it can. */
  physicalIndexText(
    intl: MangaToolsIntl,
    page: number,
    perPage: number,
    total: number
  ): string;
  /**
   * Writes the physical numbers into the line Stash draws above the grid, or
   * puts Stash's own back. Both answer whether there was a line to write.
   */
  rewritePhysicalIndex(text: string): boolean;
  restorePhysicalIndex(): boolean;
  /**
   * Seeds the physical grid's cache for one gallery. Published for the smoke
   * test: the list's file read is asynchronous, and this is the only way to have
   * a grid in hand on the first render.
   */
  primePhysicalGrid(galleryId: string, grid: unknown): void;
  /**
   * One page of a gallery's files as the list's props, or null when the order has
   * no physical meaning. Published for the smoke test; the list patch is the only
   * caller otherwise.
   */
  expandPhysicalPage(props: unknown, grid: unknown): unknown;
  /**
   * Whether a list is in the state physical pages need — path, ascending, no
   * search term, no criteria. Published by physical-button.tsx, whose toolbar
   * button is pressed exactly when this says yes.
   */
  isPhysicalView(filter: unknown): boolean;
  /**
   * The URL that puts a list into that state: the filter cleared, the sort set to
   * path ascending, and the display options left alone. Published for the smoke
   * test, which can check the query without a browser to navigate.
   */
  physicalQuery(search: string | undefined): string;
  /**
   * How many of a gallery's files are an image the gallery already showed.
   * Published for the smoke test and read by the button's tooltip.
   */
  repeatingPages(files: unknown): number;
  /**
   * Records one gallery's grid, evicting the oldest insertions past the cap.
   * Published for the smoke test: the cap is otherwise invisible from outside
   * physical-grid.ts.
   */
  rememberPhysicalGrid<T>(
    into: Map<string, T>,
    galleryId: string,
    grid: T,
    limit?: number
  ): void;
  /**
   * Forgets every gallery's file list and tells the Images tab to read again.
   * Called from the client wrapper when Stash destroys images: the deletion
   * evicts them from Apollo and the list refetches, but this cache holds the
   * files that list was built from.
   */
  forgetPhysicalGrids(): void;
  /** Runs `fn` when the file lists are forgotten; returns the way to stop. */
  watchPhysicalGrids(fn: () => void): () => void;
  /**
   * The physical-pages query documents, published so a test can pin the parts a
   * real Stash would reject. Both fake clients accept any text; see the note in
   * gallery-files.ts and CHAPTERS_QUERY_TEXT for the precedent.
   */
  GALLERY_SCOPE_QUERY_TEXT: string;
  GALLERY_FILES_QUERY_TEXT: string;
  GALLERY_FILES_WITH_IMAGES_QUERY_TEXT: string;
  GALLERY_FILE_COUNT_QUERY_TEXT: string;

  findCanonical(code?: string | null): string;
  normalize(raw: unknown): string;
  name(code: unknown, locale?: string | null): string;
  describe(raw: unknown, locale?: string | null): MangaToolsDescription | null;
  languageOptions(locale?: string | null): MangaToolsOption[];

  /** Set of enabled languages, or null for "no restriction". Populated by mangaTools.tsx. */
  enabledLanguages: Set<string> | null;
  parseEnabledLanguages(raw: unknown): Set<string> | null;
  serializeEnabledLanguages(codes: Iterable<string>): string;

  /**
   * Whether a field is drawn at all: the master and the field's own switch together.
   *
   * Every surface asks this rather than reading the two — the master is about *all* of
   * them, so nothing that draws one should have to remember it.
   */
  fieldShowing(field: MangaToolsFieldName): boolean;
  /**
   * The bare name of one of this plugin's fields, from the key it is stored under — or "" for
   * a key that is not one, and for the chapters key, which is recognised and has no name.
   *
   * The bridge between the two ways this plugin names a field: `ownField` answers with the
   * *key*, because what asks it has a key in hand, and `fieldShowing` answers for the *names*,
   * which is what the surfaces that draw a field call it by. See both in fields.ts.
   */
  fieldNameOf(key: unknown): MangaToolsFieldName | "";

  /**
   * Whether any of the four is drawn.
   *
   * The question a block *made of* the fields asks before drawing itself: an empty
   * fold with a heading over it is worse than no fold at all. Not the same question
   * as `NS.fields` — one field left on is enough to be worth drawing.
   */
  anyFieldShowing(): boolean;

  /**
   * Whether each of the plugin's four fields is shown and managed at all.
   *
   * Turned off, a field leaves every surface it appears on — the badge, the details
   * row, the edit row, the bulk row, the sidebar section and any filter that names it —
   * and the values already on galleries are kept. What it does **not** change is which
   * keys this plugin recognises: see `ownField`, which has to keep answering for a
   * field nobody is showing, or a gallery's own JSON would appear as somebody else's
   * custom field in Stash's edit form.
   */
  fieldLanguage: boolean;
  fieldCensorship: boolean;
  fieldTranslationGroup: boolean;
  fieldOriginal: boolean;
  /**
   * Whether the fields are managed at all. The master over the four above: turned off,
   * they all leave the interface together, and so do the two Manga info blocks — a block
   * whose fields are not drawn is an empty box.
   */
  fields: boolean;

  /**
   * Whether a marked gallery is read in this plugin's own lightbox.
   *
   * Off, Stash's own lightbox is left to draw — and nothing else changes: the fields,
   * the badges and the panels are all still there.
   */
  readerTakeover: boolean;
  /**
   * Whether a gallery is read by its physical files rather than by its images.
   *
   * On, a page is a **file occurrence**: content that appears several times in the
   * same gallery is shown each time, in the gallery's grid and in the reader, and
   * chapters are stored by file id. Off, every surface behaves exactly as it did
   * before this setting existed, and no page list is fetched beyond the one it
   * always fetched. See `CHAPTERS_VERSION` (2) for the field the two identities
   * share.
   */
  physicalPages: boolean;
  /**
   * Whether the physical-page mode is in effect — the setting **and** the lightbox
   * takeover it belongs to. See physicalPageMode in fields.ts.
   */
  physicalPageMode(): boolean;

  /** Whether links to the configured shops are recognised and shown at all. */
  shopLinks: boolean;
  /**
   * The shop list in force — one entry per shop, in matching order.
   *
   * `icon` is `"builtin:<key>"`, a `data:image/…` URI, or `""`.
   */
  shops: Array<{
    name: string;
    icon: string;
    domains: string[];
    regexes: string[];
  }>;
  /** The built-in presets, for the smoke test and the editor's add menu. */
  SHOPS: Array<{
    name: string;
    icon: string;
    domains: string[];
    regexes: string[];
  }>;
  /** One JSON string as a shop list; absent or unreadable reads as the presets. */
  shopsFromJson(raw: unknown): Array<{
    name: string;
    icon: string;
    domains: string[];
    regexes: string[];
  }>;
  /** The shop list as the settings store it. */
  shopsToJson(shops: unknown[]): string;
  /** A fresh copy of the built-in presets. */
  builtinShops(): Array<{
    name: string;
    icon: string;
    domains: string[];
    regexes: string[];
  }>;
  /** A domain as the list compares them. */
  normalizeDomain(raw: string): string;
  /** Whether a domain can ever be matched: two labels, no wildcards. */
  isValidDomain(raw: string): boolean;
  /** A pattern source as a regular expression, or null when it does not compile. */
  compilePattern(source: string): RegExp | null;
  /** Whether a name is already used, ignoring case; `except` is the asker. */
  nameTaken(shops: unknown[], name: string, except: number): boolean;
  /** The shop already using a domain, or null. */
  domainOwner(shops: unknown[], domain: string, except: number): unknown;
  /** A list with one item moved to just before or after another. */
  moveItem<T>(items: T[], from: number, target: number, after: boolean): T[];
  /** The stand-in icon for a shop without one: a letter and its colour. */
  shopLetter(shop: unknown): { letter: string; color: string } | null;
  /** The settings row that opens the shop editor. */
  shopsSetting: unknown;
  /** The editor dialog, for the smoke test: rendered only while it is open. */
  shopDialog: unknown;
  /** What one row of the editor would say, all of it — display is gated. */
  shopIssues(
    shops: unknown[],
    index: number,
    locale: string
  ): {
    name: string;
    domains: string;
    domainAt: string[];
    regexAt: string[];
  };
  /** The shop a link belongs to and its code, or null for any other link. */
  shopOf(raw: string): {
    shop: { name: string; icon: string; domains: string[]; regexes: string[] };
    code: string;
    url: string;
  } | null;
  /** The recognised links among a gallery's urls, in their own order. */
  shopsIn(urls: string[]): Array<{
    shop: { name: string; icon: string; domains: string[]; regexes: string[] };
    code: string;
    url: string;
  }>;
  /** Puts the shop icon heads into a form's link rows. Published for the test. */
  decorateShopUrls(form: Element): void;
  /**
   * Watches a form's link rows — mutation, in-place value rewrites, and drag
   * reorders — and returns the cleanup that removes every watcher.
   */
  watchShopUrls(form: Element, run: () => void): () => void;
  /**
   * The component that mounts the decorator into a form. Published for the smoke
   * test: *where* it is mounted is a render decision, and an element in the tree
   * is the only place that answer is visible.
   */
  shopUrlHeads: unknown;
  /**
   * Whether the Chapters tab's Create and Edit belong to this plugin.
   *
   * On, they write this plugin's own chapter field, and Stash's own chapter rows are
   * never touched. Off, the tab is Stash's again — its editor writes Stash's rows,
   * which is what it does without this plugin.
   */
  manageChapters: boolean;
  /** Whether the mark's icon is drawn in a gallery cover's info row. */
  coverIcon: boolean;
  /**
   * What taking the mark off does: whether it is asked about first, and whether this
   * plugin's fields come off with the mark.
   *
   * The mark itself always goes — that is what unmarking means. With `deleteOnUnmark`
   * off, the values stay on the gallery: hidden, and back if it is marked again.
   */
  confirmUnmark: boolean;
  deleteOnUnmark: boolean;

  /**
   * How the edit form orders the translation groups it offers.
   *
   * `name` is the order every list has always used; `use` puts the groups the
   * library holds most galleries of first, which is what a reader picking a group
   * for the gallery in front of them wants — a two-book circle starting with an
   * early character otherwise sits at the top of the menu. The groups whose usual
   * language matches this gallery's still come first either way. Only the edit
   * form's list follows it; the bulk row and the sidebar's candidates stay in name
   * order.
   */
  groupOrder: MangaToolsGroupOrder;

  /** Whether flags are drawn. Populated by mangaTools.tsx from the plugin settings. */
  showFlags: boolean;
  /** Whether the cover badge is drawn. Independent of showFlags. */
  showCoverBadge: boolean;
  /**
   * The state the two Manga info blocks open in. Only that — a block already on
   * screen keeps whatever the reader did to it.
   */
  openDetailsBlock: boolean;
  openEditBlock: boolean;
  /**
   * Whether a manga gallery's edit page hides Stash's performers field. The
   * field is hidden, never emptied: the values Stash's form holds are left
   * alone, so saving a gallery that has performers keeps them.
   */
  hidePerformers: boolean;
  /**
   * Whether a field that is switched off is left to Stash rather than hidden.
   *
   * A disabled field is not drawn by this plugin, and what this decides is whether its row on
   * Stash's own pages is *taken over* as well: taken over, the key is lifted out of the custom
   * fields Stash is handed and the value is nowhere to be seen; left alone, Stash draws its own
   * row for it — labelled with the field's name rather than this plugin's wording, which is a
   * worse-looking row than this plugin's and an invisible one without it. The value is never
   * touched either way.
   */
  showDisabledFields: boolean;
  parseFlag(raw: unknown, fallback: boolean): boolean;

  /**
   * Which of the four fields' filters the gallery list's sidebar offers, or null
   * for "every one whose field is on". Set on the plugin's own settings page, from
   * the same comma-separated storage the languages use.
   */
  sidebarFilters: Set<string> | null;
  /**
   * Whether the plugin's settings have been read from Stash at least once.
   *
   * False until the first successful configuration read, and never set back: a
   * failed re-read leaves the last values in force, which are safe to save. A save
   * while it is false is refused — the values then are the module defaults, and
   * `configurePlugin` replaces the whole map, so one toggle in that window would
   * reset every setting the library holds.
   */
  settingsLoaded: boolean;
  /** The four names the setting holds, in the fields' own order */
  SIDEBAR_FILTERS: readonly string[];
  parseSidebarFilters(raw: unknown): Set<string> | null;
  serializeSidebarFilters(names: Iterable<string>): string;
  /**
   * Whether a field's sidebar filter is offered: its field is drawn, and the reader
   * has not taken that filter off the sidebar. See fields.ts for why the two are one
   * question.
   */
  filterShowing(field: MangaToolsFieldName): boolean;

  /**
   * What the tools half makes of the page it is on. For a console, not for code:
   * `MangaTools.diag()` in the browser, when something this plugin draws is
   * missing from the page and the console says nothing about why.
   */
  diag(): MangaToolsDiagnostics;

  /**
   * The language part of Stash's filter model, as the sidebar section sees it.
   * Populated by filter-model.ts.
   */
  readLanguageFilter(
    filter: MangaToolsFilterModel
  ): MangaToolsLanguageSelection;
  /**
   * Query parameters for the filter with this selection applied, or null when
   * the list offers no custom-fields criterion to attach it to.
   */
  languageFilterQuery(
    filter: MangaToolsFilterModel,
    selection: MangaToolsLanguageSelection
  ): string | null;
  /** The censorship part of the filter, read the way readLanguageFilter does. */
  readCensorshipFilter(
    filter: MangaToolsFilterModel
  ): MangaToolsLanguageSelection;
  /**
   * Query parameters for the filter with this censorship selection applied, or
   * null when the list offers no custom-fields criterion to attach it to.
   */
  censorshipFilterQuery(
    filter: MangaToolsFilterModel,
    selection: MangaToolsLanguageSelection
  ): string | null;
  /** The manga mark's filter state: marked, unmarked, or neither. */
  readMangaFilter(filter: MangaToolsFilterModel): MangaToolsMangaState;
  /**
   * Query parameters for the filter with this manga state applied, or null when
   * the list offers no custom-fields criterion to attach it to.
   */
  mangaFilterQuery(
    filter: MangaToolsFilterModel,
    state: MangaToolsMangaState
  ): string | null;
  /**
   * The translation group's filter, in the language filter's shape: the groups
   * named in the filter, with the same include/exclude/(Any)/(None) meaning.
   */
  readGroupFilter(filter: MangaToolsFilterModel): MangaToolsLanguageSelection;
  groupFilterQuery(
    filter: MangaToolsFilterModel,
    selection: MangaToolsLanguageSelection
  ): string | null;
  /** The raw mark's filter state, in the manga mark's shape: raw, not, or neither. */
  readOriginalFilter(filter: MangaToolsFilterModel): MangaToolsMangaState;
  originalFilterQuery(
    filter: MangaToolsFilterModel,
    state: MangaToolsMangaState
  ): string | null;
  /** Re-words Stash's tags for the censorship filter, one label per tag. */
  relabelCensorshipTags(labels: string[]): void;
  /** Re-words Stash's tags for the manga filter, one label per tag. */
  relabelMangaTags(labels: string[]): void;
  /** Re-words Stash's tags for the translation group's filter. */
  relabelGroupTags(labels: string[]): void;
  /** Re-words Stash's tags for the raw filter. */
  relabelOriginalTags(labels: string[]): void;
  /**
   * Adds the Language criterion to a list's filter options, so Stash's "edit
   * filters" dialog offers a card for it. Idempotent.
   */
  registerLanguageCriterionOption(filter: MangaToolsFilterModel): void;
  /**
   * Gives the filter's criterion the Language identity Stash's own controls read,
   * without changing the type it stores itself as. Idempotent.
   */
  adoptLanguageCriterion(filter: MangaToolsFilterModel): void;
  /**
   * Re-words Stash's tags for the language filter in the list's row, one label
   * per tag in the order Stash draws them. A DOM repair, not a render — see the
   * note above it in sidebar-filter.tsx for why it cannot be anything else.
   */
  relabelTags(labels: string[]): void;
  /**
   * Words the dialog's tags from the card, one label per tag, hiding the tags the
   * card has nothing to say in — see the note above it in dialog-filter.tsx.
   */
  manageDialogTags(labels: string[]): void;
  /** The labels the card must draw itself, having found no tag of Stash's for them */
  ownTagLabels(labels: string[]): string[];
  /** Was the ✗ of a language tag in the dialog's row what was clicked? */
  clickedTagRemove(target: Element | null): boolean;

  /*
   * Changes to a selection. Shared by the sidebar section and the dialog's card,
   * which commit at different times but must mean the same thing by a click.
   */
  toggleIncluded(
    selection: MangaToolsLanguageSelection,
    code: string
  ): MangaToolsLanguageSelection;
  toggleExcluded(
    selection: MangaToolsLanguageSelection,
    code: string
  ): MangaToolsLanguageSelection;
  withModifier(
    selection: MangaToolsLanguageSelection,
    modifier: "any" | "none"
  ): MangaToolsLanguageSelection;
  withoutModifier(
    selection: MangaToolsLanguageSelection
  ): MangaToolsLanguageSelection;
  isEmptySelection(selection: MangaToolsLanguageSelection): boolean;
  sameSelection(
    a: MangaToolsLanguageSelection,
    b: MangaToolsLanguageSelection
  ): boolean;
  /**
   * The sentence for one condition of a language filter, built from Stash's own
   * messages — or null for a modifier this plugin has no wording for.
   */
  conditionLabel(
    intl: MangaToolsIntl,
    condition: MangaToolsCustomFieldCondition
  ): string | null;
  /**
   * One label per condition of the criterion, in its order, or null when any of
   * them has no wording. What Stash's tags for it should say.
   */
  tagLabels(
    intl: MangaToolsIntl,
    criterion: MangaToolsFilterCriterion
  ): string[] | null;
  /**
   * One field's tag wordings, in the order Stash draws them, or null when the
   * filter says nothing about that field. What a sidebar section writes into the
   * tags of its own field.
   */
  fieldTagLabels(
    intl: MangaToolsIntl,
    filter: MangaToolsFilterModel,
    fieldName: string
  ): string[] | null;

  /** One of this plugin's own strings, in the reader's Stash language. */
  t(intl: MangaToolsIntl, id: string): string;
  /**
   * The same string from a bare locale, for the reader half, which draws outside
   * React and so has the locale rather than an `intl` to look it up with.
   */
  stringFor(locale: string | null | undefined, id: string): string;
  /** The message catalog a locale reads from — see i18n/index.ts for the chain. */
  catalogFor(locale: string): { [id: string]: string };
  /** Every catalog, by tag */
  catalogs(): { [locale: string]: { [id: string]: string } };
}

/**
 * What the language filter is asking for.
 *
 * `modifier` is "any" (galleries carrying a language), "none" (those without)
 * or "" when the include/exclude lists are what matter — matching how Stash's
 * own sidebar filter treats its modifier as one of several candidate values
 * rather than as a separate control.
 *
 * Either list may hold several codes: EQUALS unions them, so "Japanese or
 * Traditional Chinese" is one condition. A code appears in at most one of the
 * two lists, since EQUALS and NOT_EQUALS for the same language would be a
 * contradiction and match nothing.
 */
export interface MangaToolsLanguageSelection {
  modifier: "" | "any" | "none";
  included: string[];
  excluded: string[];
}

/**
 * What the manga filter is asking for: whether a gallery is marked as manga,
 * not marked, or neither is asked.
 *
 * The mark is a presence, so the two states are the field's NOT_NULL ("marked")
 * and IS_NULL ("unmarked") — the same pair the organised filter maps its
 * true/false onto.
 */
export type MangaToolsMangaState = "" | "marked" | "unmarked";

/**
 * How the edit form orders the translation groups: by name, or by how many of the
 * library's marked galleries carry each. See `groupOrder`.
 */
export type MangaToolsGroupOrder = "name" | "use";

/** What react-intl's useIntl() gives us — only the fields this plugin touches */
export interface MangaToolsIntl {
  locale: string;
  formatMessage(
    descriptor: { id: string; defaultMessage?: string },
    values?: { [name: string]: unknown }
  ): string;
  /**
   * The line above an image list is worded with the locale's own digits and
   * separators, because Stash's is. Optional: an engine without it writes the
   * bare digits rather than failing.
   */
  formatNumber?(value: number): string;
}

/** The slice of the Apollo client this plugin uses */
export interface MangaToolsApolloClient {
  query(options: {
    query: unknown;
    /**
     * The query's variables. The tools half's own queries bake theirs into the
     * document, so it never passes any; the reader half asks for a gallery by id.
     */
    variables?: Record<string, unknown>;
    fetchPolicy?: string;
  }): Promise<{ data?: { [key: string]: unknown } }>;

  /**
   * A mutation, which Apollo also writes into its cache — whatever the mutation
   * asks for. That is why the plugin's own mutations ask for as little as they
   * can: see MARK_QUERY_TEXT in mangaTools.tsx.
   */
  mutate(options: {
    mutation: unknown;
    variables?: Record<string, unknown>;
  }): Promise<{ data?: { [key: string]: unknown } }>;

  /** The current link chain — read before replacing it (see setLink below) */
  link?: unknown;
  /** Apollo's own API for replacing the link chain after the client exists */
  setLink?(link: unknown): void;
}

/** Minimal shape of an operation as it passes through an Apollo link */
export interface MangaToolsApolloOperation {
  query: unknown;
  variables: Record<string, unknown>;
}

/** What forwarding an operation returns; only `map` is used here */
export interface MangaToolsApolloObservable {
  map(fn: (result: unknown) => unknown): MangaToolsApolloObservable;
}

/** What a link calls to pass the operation further down the chain */
export type MangaToolsApolloForward = (
  operation: MangaToolsApolloOperation
) => MangaToolsApolloObservable;

/**
 * ApolloLink's static side. Only the two entry points this plugin uses are
 * declared: `new ApolloLink(fn)` builds a single link, and
 * `ApolloLink.from([...])` composes a chain.
 */
export interface MangaToolsApolloLinkClass {
  new (
    request: (
      operation: MangaToolsApolloOperation,
      forward: MangaToolsApolloForward
    ) => MangaToolsApolloObservable
  ): unknown;

  from(links: unknown[]): unknown;
}

/**
 * One condition inside the filter's custom-fields criterion.
 *
 * Matches CustomFieldCriterionInput in Stash's schema: a field name, a modifier
 * from CriterionModifier, and a list of values. Stash's own editor only ever
 * puts one value here for EQUALS, which is why this plugin does too.
 */
export interface MangaToolsCustomFieldCondition {
  field: string;
  value?: unknown[];
  modifier: string;
}

/**
 * A filter criterion, as far as this plugin needs one.
 *
 * `criterionOption.type` is how a criterion is identified — "custom_fields" is
 * the one this plugin looks for. Read off the live object rather than imported,
 * because the model lives inside Stash's bundle.
 */
export interface MangaToolsFilterCriterion {
  criterionOption?: { type?: string };
  value?: MangaToolsCustomFieldCondition[];
  /** How the criterion writes itself into the URL */
  toQueryParams?(): { type: string; value: unknown };
}

/**
 * An entry of ListFilterOptions.criterionOptions — a factory for its criterion.
 *
 * Stash only ever reads `type` (to identify the criterion), `messageID` (the
 * card's label) and `makeCriterion` off these, which is what lets a plugin add
 * one without the class it would normally be built from.
 */
export interface MangaToolsCriterionOption {
  type: string;
  messageID: string;
  makeCriterion(): MangaToolsFilterCriterion;
}

/**
 * Stash's ListFilterModel, as far as this plugin needs one.
 *
 * Every one of these is public API, and deliberately so: the obvious way to add
 * a filter would be to build the URL query by hand, but the encoding Stash uses
 * there is private (translateJSON). Cloning the model and asking it for its own
 * query parameters keeps that knowledge in Stash.
 */
export interface MangaToolsFilterModel {
  criteria: MangaToolsFilterCriterion[];
  options?: { criterionOptions?: MangaToolsCriterionOption[] };
  clone(): MangaToolsFilterModel;
  makeQueryParameters(): string;
}

/**
 * react-router v5's history, as used by Stash's own filter hook.
 *
 * `location.state` is the history entry's own state — the place Stash keeps its
 * sidebar sections' open/closed state, and which survives a reload.
 */
export interface MangaToolsHistory {
  location: {
    pathname?: string;
    search?: string;
    state?: { [key: string]: unknown };
  };
  replace(location: {
    pathname?: string;
    search?: string;
    state?: { [key: string]: unknown };
  }): void;
}

/** The mutation StashService.useGalleryUpdate() returns */
export type MangaToolsGalleryUpdateFn = (options: {
  variables: { input: Record<string, unknown> };
}) => Promise<unknown>;

/** The mutation StashService.useConfigurePlugin() returns */
export type MangaToolsConfigurePluginFn = (options: {
  variables: { plugin_id: string; input: Record<string, unknown> };
}) => Promise<unknown>;

export type MangaToolsGql = (source: string) => unknown;

/**
 * A patch callback.
 *
 * `before` and `instead` are both handed the original arguments; `instead` has
 * `next()` appended, and what that returns is the original component — so for
 * those two the last argument is the component to fall back to (see originalFrom).
 * `after` is the odd one out: Stash appends the *rendered result* instead, and the
 * callback is expected to return it (see resultFrom).
 */
export type MangaToolsPatchFn = (...args: unknown[]) => unknown;

/**
 * A chapter as Stash's lightbox takes them: a name, and the number of the image it
 * starts at.
 *
 * The number is an index into the images the lightbox was handed, one-based —
 * which is what `gotoPage` counts in, and therefore what makes Stash's own chapter
 * menu a jump this plugin can aim: see the bridge in the reader half.
 */
export interface MangaToolsChapterEntry {
  id: string;
  title: string;
  image_index: number;
}

/**
 * What `PluginApi.hooks.useLightbox` hands back: a function that sets the
 * lightbox's own state.
 *
 * Only the parts this plugin sets are declared — the images it is to show, how
 * they are counted, and how many there are. Everything it does not pass is left
 * as it was.
 */
export type MangaToolsLightboxShow = (props: {
  images?: unknown[];
  pageSize?: number;
  pages?: number;
  totalCount?: number;
  initialIndex?: number;
  showNavigation?: boolean;
  /**
   * **The slideshow is stopped on the way in.** Stash 0.32 lets a gallery card open
   * the lightbox with the slideshow already running (`autostartGallerySlideshow`,
   * opened straight from the galleries page, #7035): its provider keeps advancing
   * Stash's own carousel under whatever a plugin drew. The reader replaces the
   * carousel, so that timer is a hidden thing moving underneath it — and when it
   * crosses a page boundary Stash unmounts the display the reader's container lives
   * in. Sending both false is the takeover asking for a still carousel. 0.31.1 has
   * the same `slideshowEnabled` in its state and its own timer, so it stops there
   * too; `slideshowAutostart` is merged into a state that has no such field, which
   * is harmless.
   */
  slideshowEnabled?: boolean;
  slideshowAutostart?: boolean;
}) => void;

export interface IPluginApi {
  /**
   * Stash's own React. Typed as the module namespace rather than a hand-written
   * interface, so `React.useState` and friends are checked against the real
   * @types/react rather than against a guess.
   */
  React: typeof import("react");

  /**
   * Components Stash registers for plugins — those wrapped in PatchComponent.
   * `Icon` is the one used here: the sidebar section's chevron, check and plus
   * marks go through Stash's own wrapper so they match its sizing and classes.
   */
  components: { Icon: ComponentType<Record<string, unknown>> };

  /**
   * Stash's route registry: one page of the plugin's own, mounted in the app's
   * router. The path is absolute and is the one the reader visits, e.g.
   * `/plugins/mangaTools`.
   */
  register: {
    route(
      path: string,
      component: ComponentType<Record<string, unknown>>
    ): void;
  };

  ReactDOM: {
    createPortal(children: ReactNode, container: Element): ReactPortal;
    /**
     * The whole of `react-dom`, which Stash hands over as the module namespace — so a
     * plugin that draws DOM of its own can put a React component from
     * `components.Icon` inside it. Optional because only one caller needs it, and a
     * Stash that did not have it would be one missing an icon rather than a header.
     *
     * **Deprecated in React 18 and gone in 19**: Stash 0.32 draws its own tree with
     * `createRoot`, so the icon goes through ReactDOMClient when it is there — see
     * ReactDOMClient below — and this is the 0.31.1 path.
     */
    render?: (element: ReactElement, container: Element) => unknown;
  };
  /**
   * `react-dom/client`, which Stash 0.32 hands over and 0.31.1 (React 17) has
   * nothing of. Only `createRoot` is used: the reader draws Stash's own icon into
   * hosts of its own, and one root per host is what React 18 wants.
   */
  ReactDOMClient?: {
    createRoot(container: Element): {
      render(node: ReactNode): void;
      unmount(): void;
    };
  };

  /** Used as a fallback source for `gql` if libraries.Apollo has none */
  GQL?: { gql?: MangaToolsGql };

  libraries: {
    Apollo?: {
      gql?: MangaToolsGql;
      ApolloLink?: MangaToolsApolloLinkClass;
    };
    /** react-bootstrap: settings switches, the sidebar's button/collapse, the modal */
    Bootstrap?: {
      Form: {
        Switch: ComponentType<Record<string, unknown>>;
        /**
         * react-bootstrap's group and label, for a form laid out like Stash's own
         * rows (`form-group row`, then a `col-form-label`). Optional: only the
         * shop editor draws a form of its own.
         */
        Group?: ComponentType<Record<string, unknown>>;
        Label?: ComponentType<Record<string, unknown>>;
        /**
         * The form control, used `as="select"` for the one single-choice setting.
         * Optional because only that row needs it — Stash's own SelectSetting draws
         * the same thing, so a Stash that has one has both.
         */
        Control?: ComponentType<Record<string, unknown>>;
      };
      Button: ComponentType<Record<string, unknown>>;
      /**
       * The card a settings section's rows sit in. Optional: the settings page
       * falls back to a plain `.card` div, which is the markup react-bootstrap
       * draws anyway.
       */
      Card?: ComponentType<Record<string, unknown>>;
      /** The nav family, for the entry in Stash's own top bar. */
      Nav?: ComponentType<Record<string, unknown>> & {
        Link?: ComponentType<Record<string, unknown>>;
      };
      Collapse: ComponentType<Record<string, unknown>>;
      /**
       * react-bootstrap's tooltip pair, for the texts too long for a `title`
       * attribute (the shop editor's pattern hint, and a duplicate domain).
       * Optional: the code falls back to `title` when a Stash exposes neither.
       */
      OverlayTrigger?: ComponentType<Record<string, unknown>>;
      /** The controlled overlay behind the shop editor's add menu. */
      Overlay?: ComponentType<Record<string, unknown>>;
      Tooltip?: ComponentType<Record<string, unknown>>;
      /** The popover pair, for the shop editor's "add" menu (react-bootstrap 1.x). */
      Popover?: ComponentType<Record<string, unknown>> & {
        Content?: ComponentType<Record<string, unknown>>;
        Title?: ComponentType<Record<string, unknown>>;
      };
      /** Grid columns, for the same rows. */
      Row?: ComponentType<Record<string, unknown>>;
      Col?: ComponentType<Record<string, unknown>>;
      /**
       * The dialog, for the one thing this plugin asks before doing. `Body` and
       * `Footer` are react-bootstrap's static sub-components, so they are declared
       * as optional properties of the component rather than as a namespace.
       */
      Modal?: ComponentType<Record<string, unknown>> & {
        Body?: ComponentType<Record<string, unknown>>;
        Footer?: ComponentType<Record<string, unknown>>;
      };
    };
    Intl: { useIntl(): MangaToolsIntl };
    /** FontAwesome's icon definitions, looked up by name */
    FontAwesomeSolid?: { [iconName: string]: unknown };
    FontAwesomeRegular?: { [iconName: string]: unknown };
    /** react-router-dom, used to push the filter URL the way Stash itself does */
    ReactRouterDOM: {
      useHistory(): MangaToolsHistory;
      /** The router's link, for the top-bar entry's navigation. */
      NavLink?: ComponentType<Record<string, unknown>>;
      /**
       * The router's switch and route, for a plugin page with more than one
       * path. Stash appends every registered route as a sibling and renders
       * each one that matches — v5 matches a prefix — so a plugin's own
       * sub-paths are matched inside its one registered route.
       */
      Switch?: ComponentType<Record<string, unknown>>;
      Route?: ComponentType<Record<string, unknown>>;
    };
    /** react-select as a namespace import: the component is its default export */
    ReactSelect: { default?: unknown; Select?: unknown };
  };

  utils: {
    StashService: {
      getClient(): MangaToolsApolloClient;
      useConfigurePlugin(): [MangaToolsConfigurePluginFn];
      /**
       * Stash's own gallery-update mutation, cache eviction included. The same
       * one its organized button uses, which is what a single click on a gallery
       * needs — the edit form's Save is no use for a switch meant to be flipped
       * from the toolbar without opening anything.
       */
      useGalleryUpdate(): [MangaToolsGalleryUpdateFn];
    };
  };

  Event: {
    addEventListener(name: string, callback: (event: unknown) => void): void;
  };

  /**
   * Stash's own hooks, for the one thing in either half that needs to be a React
   * component: a handle on the lightbox, which is React state and reachable no
   * other way. See the reader half's bridge.
   */
  hooks: {
    useLightbox(
      state?: unknown,
      chapters?: MangaToolsChapterEntry[]
    ): MangaToolsLightboxShow;
  };

  patch: {
    /**
     * Observes a registered component's arguments. The callback receives the
     * arguments and must return the arguments to pass on — returning them
     * unchanged renders nothing differently, which is how the plugin reads
     * GalleryList's selection without affecting it.
     */
    before(target: string, fn: MangaToolsPatchFn): void;
    instead(target: string, fn: MangaToolsPatchFn): void;
    /**
     * Wraps a registered component's *output*. The callback receives the
     * arguments with the rendered result appended, and returns what should be
     * rendered instead — which, to add something, is the result and then it.
     *
     * Prefer this to `instead` whenever the original is only being appended to:
     * it never calls the original component, so a component with hooks inside
     * (GalleryCard.Overlays uses useMemo) cannot be broken by the patch, and it
     * composes with another plugin's `instead` on the same target, which sees
     * the original rather than whatever this plugin made of it.
     */
    after(target: string, fn: MangaToolsPatchFn): void;
  };
}

declare global {
  interface Window {
    /** Injected by Stash before any plugin script runs */
    PluginApi?: IPluginApi;
    /** Published by languages.ts, consumed by mangaTools.tsx */
    MangaTools?: MangaToolsNamespace;
  }
}

/**
 * Returns Stash's PluginApi, or throws if it is missing.
 *
 * Deliberately not a "check and give up quietly" guard. Stash injects
 * PluginApi before it loads any plugin script, so its absence means something
 * is wrong at the loading level rather than that the plugin should sit out a
 * while — and since a bundled entry point has no early `return` to gracefully
 * bail with, throwing is both the honest and the simplest signal. The message
 * is the only thing the user gets, so it names the plugin and the cause.
 */
export function requirePluginApi(): IPluginApi {
  const api = window.PluginApi;
  if (!api) {
    throw new Error(
      "[mangaTools] window.PluginApi is missing — the plugin cannot load"
    );
  }
  return api;
}

/**
 * `gql`, wherever this Stash keeps it.
 *
 * The tag normally comes off the Apollo library Stash loads; the fallback is the
 * plugin API's own GQL namespace, which is a different object with the same
 * function on it. Whichever answers builds the document — handing Apollo a plain
 * string instead does not work, and fails quietly enough to have shipped once
 * (see MARK_QUERY_TEXT).
 *
 * Null, with a log, when neither is there. Every caller has to handle that anyway
 * (there is nothing to send), and `what` is what the log says it could not build.
 *
 * Here rather than in either half because both ask: the tools half builds its
 * gallery queries and its mark mutation with it, the reader half its one gallery
 * query. It was the tools half's until the two were bundled.
 */
export function gqlDoc(text: string, what: string): unknown {
  const api = requirePluginApi();
  const gql = api.libraries.Apollo?.gql || api.GQL?.gql;
  if (!gql) {
    console.error("[mangaTools] gql not available, cannot " + what);
    return null;
  }

  return gql(text);
}
