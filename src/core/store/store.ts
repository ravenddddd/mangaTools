/**
 * The tools half's own state — the spine the surfaces hang off.
 *
 * What lives here is the gallery store, the field values lifted out of a
 * custom_fields map, and the translation-group readers. The change signal lives
 * in events.ts, the Apollo client in client.ts, the settings round trip in
 * settings/sync.ts, and the URL questions in location.ts; their public names are
 * re-exported below so callers still import one module. Nothing here renders a
 * single element.
 *
 * **The rule this module exists to keep**: a surface imports from here, never from
 * another surface. manage.tsx holds the patches and draws the rows; the sidebar,
 * the dialog and the details tab are modules of their own; and each of them
 * reaches down to this file instead of sideways into one another, so the
 * dependency has one direction and there is no cycle to be surprised by. That was
 * the reason the split could not start with a screen: every screen already
 * reached into this state, so this had to come out first.
 *
 * The plugin's own facts live here too — the six field names, the plugin id, and
 * the map type the GraphQL answers come back as — because both this file and
 * every surface name them, and one declaration is what keeps two spellings from
 * drifting apart.
 *
 * @packageDocumentation
 */
import { FALLBACK_LOCALE, collatorFor } from "../fields/languages";
import {
  CENSORSHIP_FIELD_NAME,
  CHAPTER_FIELD_NAME,
  FIELD_NAME,
  MANGA_FIELD_NAME,
  ORIGINAL_FIELD_NAME,
  TRANSLATION_GROUP_FIELD_NAME,
  pickField,
  translationGroupOf,
} from "../fields";
import { normalizeCensorship } from "../fields/censorship";
import {
  applyPendingFields,
  settlePendingFields,
} from "../fields/pending-fields";
import { setMarkedLookup } from "./store-bridge";
import { gqlDoc, requirePluginApi } from "../plugin-api";
import { emit, emitRoute } from "./events";
import {
  forgetsGridAfter,
  operationName,
  refreshesStoreAfter,
  stashClient,
} from "../client";
import { refreshSettings } from "../settings/sync";
import type {
  MangaToolsApolloClient,
  MangaToolsCustomFields,
} from "../plugin-api";

export { emit, subscribe, useGlobalVersion } from "./events";
export {
  forgetsGridAfter,
  refreshesStoreAfter,
  stashClient,
} from "../client";
import { locationEventPathname, pathNow } from "../location";
export { currentGalleryId, isGalleryContext, pathNow } from "../location";
export { saveReaderSettings, saveSettings } from "../settings/sync";

// Throws if Stash has not injected its API, the one thing that can go wrong at
// load time. Binding the result once gives every reference below a
// non-optional type without a single non-null assertion later on.
function pluginApi() {
  return requirePluginApi();
}

export {
  CENSORSHIP_FIELD_NAME,
  CHAPTER_FIELD_NAME,
  FIELD_NAME,
  MANGA_FIELD_NAME,
  ORIGINAL_FIELD_NAME,
  TRANSLATION_GROUP_FIELD_NAME,
};

export { PLUGIN_ID } from "../plugin-id";

/** The Gallery custom_fields map as it comes back from GraphQL */
export type CustomFieldsMap = MangaToolsCustomFields;

/**
 * galleryId -> that gallery's custom fields, or null before the first answer.
 *
 * The whole map is kept rather than the values this plugin reads, because the
 * query fetches it whole anyway (a single key cannot be projected out of the
 * GraphQL Map scalar) and because a second field would otherwise mean a second
 * store. What is in here is only ever from a gallery that carries one of the
 * plugin's fields — see refresh().
 *
 * Null and empty are different answers, and telling them apart is the whole
 * reason this is nullable rather than starting as an empty map: a gallery
 * *missing* from a filled store is one the server does not consider manga, while
 * an empty store means the question has not been asked yet. See isMarkedNow. The
 * map is replaced wholesale by a successful fetch, and a refresh that fails
 * leaves the previous one standing — the last answer keeps working, and this only
 * ever goes from null to a map.
 *
 * Which is why the writes read it with `?.`: a click that arrives before the
 * first answer has no map to put the change in, and fabricating one would be
 * answering the question with a guess — an empty map says "nothing is manga",
 * which would take the badge off every other gallery on the page. Such a click
 * still writes to the server, with pending fields carrying it into any edit form
 * Save; the answer arrives with the refresh that follows it (refreshAfterWrite),
 * and the switch follows then.
 */
export let store: Map<string, CustomFieldsMap> | null = null;

/**
 * The galleries' own links, by id, from the same query as the store.
 *
 * Stash's `urls` are plain strings — the shop feature reads them, and **nothing
 * is written back**: a gallery's links stay Stash's data. Kept beside the store
 * rather than inside it because every existing reader of the store wants the
 * custom fields and nothing else.
 */
export let galleryUrls: Map<string, string[]> | null = null;

let inFlight: Promise<unknown> | null = null;
/** Whether the store's startup hook has run. */
export let started = false;
let lastLoggedSize = -1;
let storeGeneration = 0;
const latestWrites = new Map<string, symbol>();
const pendingChapters = new Map<
  string,
  { previous: string | undefined; value: string }
>();

/**
 * Settles one optimistic store write.
 *
 * @param succeeded - Whether the server write succeeded
 */
type StoreWriteSettle = (succeeded: boolean) => void;

/**
 * Applies an optimistic store entry and returns the function that settles it.
 *
 * A failure restores the previous entry and only fires when this write is still
 * the latest for the gallery; a newer write owns the entry. Every write also
 * advances the generation so an older refresh cannot put the old answer back.
 *
 * @param galleryId - Gallery whose store entry is written
 * @param next - New custom fields map, null to remove, or undefined to leave the entry alone
 * @returns A callback that settles the write with the server outcome
 */
export function writeStoreOptimistically(
  galleryId: string,
  next: CustomFieldsMap | null | undefined
): StoreWriteSettle {
  const token = Symbol(galleryId);
  latestWrites.set(galleryId, token);
  storeGeneration += 1;
  const previous = store?.get(galleryId);
  if (next !== undefined && store) {
    if (next === null) store.delete(galleryId);
    else store.set(galleryId, next);
  }
  return (succeeded: boolean) => {
    if (latestWrites.get(galleryId) !== token) return;
    latestWrites.delete(galleryId);
    if (succeeded || next === undefined || !store) return;
    storeGeneration += 1;
    if (previous === undefined) store.delete(galleryId);
    else store.set(galleryId, previous);
    emit();
  };
}

/**
 * Holds a chapter write's previous value until the server confirms or refuses it
 *
 * @param galleryId - Gallery whose chapter write is pending
 * @param value - Chapter value being written
 * @param previous - Chapter value held before the write
 */
export function notePendingChapter(
  galleryId: string,
  value: string,
  previous: string | undefined
): void {
  pendingChapters.set(galleryId, { previous, value });
}

/**
 * Drops a pending chapter write when it matches the latest known value.
 *
 * @param galleryId - Gallery whose pending chapter is checked
 * @param value - Stored chapter value that landed
 */
export function clearPendingChapter(galleryId: string, value: string): void {
  const pending = pendingChapters.get(galleryId);
  if (pending?.value === value) pendingChapters.delete(galleryId);
}

/**
 * Reads the language value out of custom_fields.
 *
 * Two lines over the generic helper in fields.ts, so that the call sites below
 * say which field they mean rather than repeating its name.
 *
 * @param customFields - Gallery custom fields to read from
 * @returns The stored language code, or the empty string when absent
 */
export function pickLanguage(customFields: unknown): string {
  return pickField(customFields, FIELD_NAME);
}

/**
 * The censorship mark a gallery's custom fields carry.
 *
 * Through normalizeCensorship, so anything that is not one of the two known
 * values — including a key this plugin did not write — reads as "not marked"
 * rather than being shown or guessed at.
 *
 * @param customFields - Gallery custom fields to read from
 * @returns The normalized censorship value, or the "not marked" value
 */
export function censorshipOf(customFields: unknown): string {
  return normalizeCensorship(pickField(customFields, CENSORSHIP_FIELD_NAME));
}

/** The client whose `mutate` has been wrapped for the save below. */
let watchedClient: MangaToolsApolloClient | null = null;

/**
 * Refetches the store after **Stash saves a gallery**.
 *
 * The store refreshes at startup, on navigation, and after this plugin's own
 * writes. A save from Stash's edit form is none of those: the route does not
 * change and no plugin write happens. That is visible on the manga block, whose
 * shop row reads the gallery's `urls` from the store: a URL added and saved
 * would leave the badges stale until the next navigation.
 *
 * The client's `mutate` is wrapped once. The mutation is recognised by its
 * **operation name** (`GalleryUpdate`), which is the generated document's own
 * name, not text Stash has to keep stable. The wrapper refreshes the store after
 * such a save, and first merges pending quiet fields and the latest chapters into
 * its whole-map custom_fields payload (see `withLatestQuietFields`). The plugin's
 * own writes go through the same wrapper and refresh through `refreshAfterWrite`
 * as before; a refresh they already asked for coalesces onto the same request.
 */
export interface ImageListChange {
  /** The mutation's operation name */
  name: string;
  /** The mutation's variables, as sent */
  variables: Record<string, unknown> | undefined;
}

const imageListWatchers = new Set<(change: ImageListChange) => void>();

/**
 * Runs `fn` after a mutation that changes image files or gallery membership succeeds
 *
 * @param fn - Called with the mutation that changed image lists
 */
export function watchImageLists(fn: (change: ImageListChange) => void): void {
  imageListWatchers.add(fn);
}

type GalleryUpdateOptions = Parameters<MangaToolsApolloClient["mutate"]>[0];

interface GalleryUpdateParts {
  galleryId: string;
  full: unknown;
  input: Record<string, unknown>;
  customFields: Record<string, unknown>;
}

function galleryUpdateParts(
  options: GalleryUpdateOptions
): GalleryUpdateParts | null {
  const input = options.variables?.input as
    | { id?: unknown; custom_fields?: { full?: unknown } }
    | undefined;
  const id = input?.id;
  const full = input?.custom_fields?.full;
  if (
    (typeof id !== "string" && typeof id !== "number") ||
    !full ||
    typeof full !== "object"
  ) {
    return null;
  }
  return {
    galleryId: String(id),
    full,
    input: input as Record<string, unknown>,
    customFields: input?.custom_fields as Record<string, unknown>,
  };
}

/**
 * Replaces fields in a `GalleryUpdate` full map with the latest quiet writes:
 * pending plugin fields from the toolbar and the store's latest chapters.
 *
 * Quiet writes leave Stash's cached gallery alone so an open edit form is not
 * reinitialised. Its Save still sends the whole `custom_fields` map back, so the
 * stale values must be corrected here before the mutation leaves.
 */
function withLatestQuietFields(options: GalleryUpdateOptions): {
  options: GalleryUpdateOptions;
  settled: { galleryId: string; full: unknown } | null;
} {
  const parts = galleryUpdateParts(options);
  if (!parts) return { options, settled: null };

  const held = store?.get(parts.galleryId);
  const chapter: Record<string, string> = {};
  const pending = pendingChapters.get(parts.galleryId);
  const chapters = pending
    ? pending.previous
    : held
      ? pickField(held, CHAPTER_FIELD_NAME)
      : undefined;
  if (chapters !== undefined) chapter[CHAPTER_FIELD_NAME] = chapters;
  const applied = applyPendingFields(parts.galleryId, parts.full, chapter);
  const settled = { galleryId: parts.galleryId, full: applied.values };
  if (!applied.changed) return { options, settled };

  const variables = options.variables as Record<string, unknown>;
  return {
    options: {
      ...options,
      variables: {
        ...variables,
        input: {
          ...parts.input,
          custom_fields: {
            ...parts.customFields,
            full: applied.values,
          },
        },
      },
    },
    settled,
  };
}

function installStoreRefresh(): void {
  const client = stashClient();
  if (!client || client === watchedClient) return;
  watchedClient = client;

  const mutate = client.mutate.bind(client);
  client.mutate = (options) => {
    const name = operationName(options?.mutation);
    const prepared =
      name === "GalleryUpdate"
        ? withLatestQuietFields(options)
        : { options, settled: null };
    const result = mutate(prepared.options);
    if (prepared.settled) {
      const settled = prepared.settled;
      result.then(
        () => settlePendingFields(settled.galleryId, settled.full),
        () => {}
      );
    }
    if (
      refreshesStoreAfter(
        name,
        prepared.options.variables as Record<string, unknown> | undefined
      )
    ) {
      result.then(
        () => refreshAfterWrite(),
        // A rejected save heard nothing from the server; refreshing would ask
        // about a state that did not change.
        () => {}
      );
    }
    // Image/membership changes invalidate caches built from the gallery's files:
    // the physical grid's file list and the Chapters tab's page list.
    if (forgetsGridAfter(name)) {
      result.then(
        () => {
          const change: ImageListChange = {
            name: name || "",
            variables: options.variables as Record<string, unknown> | undefined,
          };
          imageListWatchers.forEach((fn) => {
            fn(change);
          });
        },
        () => {}
      );
    }
    return result;
  };
}

/**
 * The one query behind the store: every gallery carrying the manga mark, with its
 * whole custom_fields map and urls. `custom_fields` is a GraphQL Map scalar, so a
 * single key cannot be projected out; filtering by mark gives the rest as well.
 */
let mapQuery: unknown = null;

function mapQueryDoc(): unknown {
  if (!mapQuery) {
    mapQuery = gqlDoc(
      [
        "query MangaToolsMap {",
        "  findGalleries(",
        "    gallery_filter: {",
        '      custom_fields: [{ field: "' +
          MANGA_FIELD_NAME +
          '", modifier: NOT_NULL }]',
        "    }",
        "    filter: { per_page: -1 }",
        "  ) {",
        "    count",
        "    galleries {",
        "      id",
        "      custom_fields",
        "      urls",
        "    }",
        "  }",
        "}",
      ].join("\n")
    );
  }
  return mapQuery;
}

/** What one query above returns, as far as this plugin cares */
type GalleriesPayload = {
  galleries?: Array<{
    id: string;
    custom_fields?: CustomFieldsMap;
    urls?: string[];
  }>;
};

/**
 * Whether a fresh answer says anything different from the store already held.
 *
 * A refresh runs on every route change, so most answers are the same galleries
 * again. Announcing one of those as a store change would clear every derived
 * cache, including the sidebar's candidate lists, for nothing.
 */
function storeDiffers(
  next: Map<string, CustomFieldsMap>,
  urlsNext: Map<string, string[]>
): boolean {
  const current = store;
  const currentUrls = galleryUrls;
  if (!current || !currentUrls) return true;
  if (current.size !== next.size) return true;

  for (const [id, fields] of next) {
    const held = current.get(id);
    if (!held || JSON.stringify(held) !== JSON.stringify(fields)) return true;
    const heldUrls = currentUrls.get(id);
    const nextUrls = urlsNext.get(id) || [];
    if (
      !heldUrls ||
      heldUrls.length !== nextUrls.length ||
      heldUrls.some((url, i) => url !== nextUrls[i])
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Refetches the map, and with it answers the question every reader asks. There
 * is one query (see {@link mapQueryDoc}) and its result *replaces* the store
 * rather than being merged into it: a gallery the server no longer answers with
 * is one that stopped being manga, and it has to leave the map for that to be
 * visible.
 *
 * Concurrent calls share one in-flight request.
 */
function refresh(): Promise<unknown> {
  if (inFlight) return inFlight;

  // One field, and deliberately not the two it used to be. What comes back is the
  // gallery's *whole* custom_fields map, so a gallery found by the mark gives
  // this plugin its language and its censorship value as well — and a gallery
  // without the mark is in nobody's answer, which is what makes the store itself
  // the gate: everything drawn from it appears only on galleries that are manga.
  const query = mapQueryDoc();
  if (!query) return Promise.resolve();

  // No client, no answer — and the store stays null, which is the honest thing
  // for it to say. The next refresh tries again.
  const client = stashClient();
  if (!client) return Promise.resolve();

  // no-cache rather than network-only, for the reason the settings query gives
  // (see refreshSettings): the answer would be written into Apollo's normalised
  // cache, and these are *Gallery* objects — so every refresh would push this
  // plugin's custom_fields into each marked gallery already in the cache. Stash's
  // edit form reinitialises itself whenever the gallery it was built from changes
  // (enableReinitialize in GalleryEditPanel), so that write lands as "the reader's
  // unsaved typing is thrown away". The store here is this plugin's own, and
  // nothing else reads that copy.
  const generation = storeGeneration;
  inFlight = client
    .query({ query, fetchPolicy: "no-cache" })
    .then((res) => {
      if (generation !== storeGeneration) return;
      const next: Map<string, CustomFieldsMap> = new Map();
      const urlsNext: Map<string, string[]> = new Map();
      const data = res?.data;
      const result = data
        ? (data.findGalleries as GalleriesPayload | undefined)
        : undefined;
      const galleries = result?.galleries || [];

      galleries.forEach((g) => {
        if (g.custom_fields) next.set(String(g.id), g.custom_fields);
        urlsNext.set(
          String(g.id),
          (g.urls || []).map((url) => String(url))
        );
      });

      if (storeDiffers(next, urlsNext)) {
        store = next;
        galleryUrls = urlsNext;
        emit();
      }

      // Only log when the count changes, so repeated refreshes do not spam the
      // console. This line is the first thing to check when a badge does not show
      // up: if it says 0, the query worked but no gallery is marked as manga, so
      // the problem is the data rather than the plugin.
      if (next.size !== lastLoggedSize) {
        lastLoggedSize = next.size;
        console.info(
          "[mangaTools] loaded " + next.size + " gallery(ies) marked as manga"
        );
      }
    })
    .catch((e) => {
      // Deliberately do not clear what we already have — stale values beat
      // none, and the next refresh will try again. Query syntax errors land
      // here too (Apollo throws GraphQL errors), so this log has to be loud.
      console.error(
        "[mangaTools] failed to fetch custom fields, marks will not show. Raw error:",
        e
      );
    })
    .then(() => {
      inFlight = null;
    });

  // Assigned synchronously above; the assertion only satisfies narrowing.
  return inFlight!;
}

/**
 * The URL this plugin's own files are served under, or "" when it cannot be found.
 *
 * A plugin cannot ask. `PluginApi` never says where its files live, and the ID is
 * not knowable from the source either — the yml file's name decides it, so the
 * installed copy may be `mangaToolsTest` while the code says `mangaTools`. The
 * tags Stash injects are the only self-reference on the page: `hooks/useScript`
 * appends a `<script src>` and `useCSS` a `<link>`, both pointing at this plugin.
 *
 * Both are checked, and neither by file name alone: what the backend puts in
 * those URLs is its own business. The last path segment is dropped and what is
 * left is the directory the plugin is served from, whatever it is called.
 */
function ownBaseUrl(): string {
  const tags: Element[] = [];
  const scripts = document.querySelectorAll("script[src]");
  for (let i = 0; i < scripts.length; i++) tags.push(scripts[i]);
  const links = document.querySelectorAll('link[rel="stylesheet"]');
  for (let i = 0; i < links.length; i++) tags.push(links[i]);

  for (const tag of tags) {
    const url =
      (tag as HTMLScriptElement).src || (tag as HTMLLinkElement).href || "";
    if (/mangaTools/.test(url)) return url.replace(/[^/]*$/, "");
  }
  return "";
}

/** Every script and stylesheet URL on the page, for the log below */
function pageAssetUrls(): string[] {
  const urls: string[] = [];
  const tags = document.querySelectorAll("script[src], link[rel=stylesheet]");
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i];
    urls.push(
      (tag as HTMLScriptElement).src || (tag as HTMLLinkElement).href || ""
    );
  }
  return urls;
}

/**
 * Where this plugin's files are served from, learned once at load.
 *
 * Empty when it could not be worked out, and the switch's icon then falls back to
 * the stylesheet's own relative URL — which is the same answer arrived at
 * differently, and is what the CSS carries by default.
 */
export let assetBase = "";

/** Starts the store: learns the asset base, listens for routes and loads data. */
export function start(): void {
  if (started) return;
  started = true;

  // Silent when it works, which it does on the Stash this was written against —
  // the tag gives /plugin/<id>/ and the switch keeps its icon. It speaks only when
  // the lookup fails, and then prints the page's own URLs, because that is the
  // only way to see what shape they are on a Stash that answers differently.
  assetBase = ownBaseUrl();
  if (!assetBase) {
    console.error(
      "[mangaTools] could not tell where my own files are served from, so the " +
        "switch's icon falls back to the stylesheet's own relative URL. " +
        "Scripts and stylesheets on this page: " +
        pageAssetUrls().join(", ")
    );
  }

  // **The route listener goes on first**, before anything that can fail. It is what
  // a navigation is noticed by — every path-gated thing in this half redraws off
  // it — and it used to be the last statement here, behind two network calls. The
  // one failure that costs the most was therefore the one most easily reached.
  if (pluginApi().Event?.addEventListener) {
    let lastPath = pathNow();
    pluginApi().Event.addEventListener("stash:location", (event: unknown) => {
      const path = locationEventPathname(event) ?? pathNow();
      // Closing a lightbox steps back through its history entry and reports the
      // same path again, and a list's sort or filter only rewrites the query.
      // Neither is a navigation of this half's: only a new pathname needs the
      // store and settings read again.
      if (path !== lastPath) {
        lastPath = path;
        refresh();
        refreshSettings();
        // Tell subscribers to recompute isGalleryContext(), without treating the
        // route update as a gallery-data change.
        emitRoute();
      }
    });
  } else {
    // Loud, because it is silent otherwise: with no event the plugin still reads
    // the right path (see pathNow), but it only *notices* a change when something
    // else redraws — so the symptom is a row that appears a page late or not at
    // all, which is exactly the symptom this guard used to hide.
    console.error(
      "[mangaTools] Stash has no stash:location event, so the plugin will not " +
        "hear about navigation on its own; rows it gates on the route may only " +
        "appear once something else redraws."
    );
  }

  refresh();
  refreshSettings();
  // The store follows Stash's own gallery saves — see installStoreRefresh.
  installStoreRefresh();
}

/**
 * Refetches the gallery map, waiting for any fetch that is already in flight.
 *
 * Used after a write, and by the translation group's menu. Both halves matter:
 *   - calling refresh() directly would usually be **skipped**, because refresh()
 *     shares one in-flight request — so the badges would keep the old flag until
 *     the next navigation or reload.
 *   - simply clearing inFlight and starting a new fetch would let the older
 *     response land afterwards and put the previous language back, since that
 *     request was built before the write.
 */
export function refreshAfterWrite(): void {
  const pending = inFlight;
  if (pending) {
    // inFlight is cleared by this promise's own final handler, which runs
    // before this callback, so refresh() starts a genuinely new request.
    pending.then(() => {
      refresh();
    });
  } else {
    refresh();
  }
}

/**
 * Refetches the store for the translation group's menu, because it is about to be
 * read.
 *
 * The one thing a list of this Stash's groups has to be is *current*, and the
 * moment it changes is the moment somebody saves a gallery that used a new name:
 * the store is otherwise only refreshed at startup, on navigation and after
 * writes, so without this the menu goes on offering to create the very name the
 * gallery in front of it carries — and offering a group that only this gallery
 * ever used, now that it no longer does.
 *
 * Once per opening of the menu, running the same query as refresh(). A fetch
 * already in flight is waited on before this one starts: it may have been built
 * before the save whose name the menu should list. Nothing waits on the answer:
 * the menu opens with what is in hand and is redrawn when the fetch lands.
 */
export function refreshForSuggestions(): void {
  refreshAfterWrite();
}

// Two readers over the gallery map, and the bridges the reading half is handed for
// it. Nothing here fetches: the store is refresh()'s, above.

/**
 * The library's translation groups, published rather than reachable by name.
 *
 * The sidebar's group filter renders in Stash's sidebar, one module away from the
 * store, and the store is module state on purpose: a second reader of it would be a
 * second answer to "which groups does this library hold", which is the class of bug
 * this file has paid for more than once (see fields.ts on why one list is asked by
 * everything). So the function is published, not the map. The other thing that
 * filter needs, `usualLanguagesOf`, is published the same way from fields.ts.
 */
let translationGroupsProvider: ((locale?: string) => string[]) | null = null;

/**
 * Test seam for the group list, which otherwise comes from the gallery store
 *
 * @param provider - Group list provider, or null to use the store
 * @returns When the provider is called, the translation group names for the locale
 */
export function setTranslationGroupsProvider(
  provider: ((locale?: string) => string[]) | null
): void {
  translationGroupsProvider = provider;
}

/**
 * Lists the translation groups currently in use.
 *
 * @param locale - Locale used for sorting
 * @returns Known translation group names
 */
export function translationGroups(locale?: string): string[] {
  return (translationGroupsProvider || knownTranslationGroups)(locale);
}

/**
 * The translation groups already in use, in the order the edit field offers them.
 *
 * Out of this plugin's own store, which is the same set of galleries everything
 * else here is about: every marked gallery carries its whole custom_fields map,
 * so the values in use are in memory already and no query is needed for them.
 * Empty until the first answer, which is right — before that there is nothing to
 * suggest, and the field is a plain text box regardless.
 *
 * Recomputed on every call rather than cached. The field that asks writes on every
 * keystroke, so this does run once per character — but it walks the marked
 * galleries and sorts the *distinct* names, which is tens of entries, and a walk
 * of a few thousand maps is not worth an invariant that can go stale: the store is
 * both replaced by a refresh and written into in place, and a cache keyed on
 * either one would be quietly wrong about the other.
 *
 * Case is left alone. Two groups whose names differ only in case are two names as
 * far as this is concerned, and folding them here would mean deciding which
 * spelling to offer somebody who typed the other one.
 *
 * **The order is the reader's collation, not the default sort.** A group is a free
 * text name, and most of this library's are Japanese; `Array.sort()` compares UTF-16
 * code units, which puts every kana and kanji somewhere no reader of Japanese would
 * look for it. `locale` is the UI locale the caller has in hand; without one the
 * plugin's fallback is used, which is still a collation.
 *
 * @param locale - Locale used for sorting
 * @returns The known group names sorted in the reader's collation
 */
export function knownTranslationGroups(locale?: string): string[] {
  const tally = translationGroupTally();
  if (!tally) return [];

  return orderGroupNames(Object.keys(tally), locale);
}

/**
 * The same names, most-used first, ties in the same collation.
 *
 * What "used" counts is a marked gallery carrying the name — the store's own set,
 * the one these options come from. Recomputed per call for the reason above.
 *
 * @param locale - Locale used for sorting
 * @returns The known group names, most used first
 */
export function knownTranslationGroupsByUse(locale?: string): string[] {
  const tally = translationGroupTally();
  if (!tally) return [];

  return orderGroupNamesByUse(Object.keys(tally), tally, locale);
}

/**
 * A set of group names in the reader's collation.
 *
 * Pure and exported for the unit tests: this is the rule that replaced the default
 * `Array.sort()`, and a test that only saw the fixture's two names could not tell
 * the two orders apart. See knownTranslationGroups for why collation and not code
 * units.
 *
 * @param names - Group names to sort
 * @param locale - Locale used for sorting
 * @returns The names sorted in the reader's collation
 */
export function orderGroupNames(names: string[], locale?: string): string[] {
  const collator = collatorFor(locale || FALLBACK_LOCALE);
  return names.slice().sort((a, b) => collator.compare(a, b));
}

/**
 * The same, most-used first, ties in the same collation.
 *
 * `tally` is what translationGroupTally returns; a name it does not hold counts as
 * none, so a caller can pass the list it wants ordered without a second rule.
 *
 * @param names - Group names to sort
 * @param tally - Usage count per group name
 * @param locale - Locale used for sorting
 * @returns The names ordered by usage count, ties in the reader's collation
 */
export function orderGroupNamesByUse(
  names: string[],
  tally: { [name: string]: number },
  locale?: string
): string[] {
  const collator = collatorFor(locale || FALLBACK_LOCALE);
  return names
    .slice()
    .sort(
      (a, b) => (tally[b] || 0) - (tally[a] || 0) || collator.compare(a, b)
    );
}

/**
 * Name -> how many marked galleries carry it, or null before the store answers.
 *
 * One walk for both orders. Split out because the two answers differ only in what
 * they do with it, and a second walk would be a second place for the counting rule
 * to live.
 */
function translationGroupTally(): { [name: string]: number } | null {
  if (!store) return null;

  const tally = Object.create(null) as { [name: string]: number };
  store.forEach((fields) => {
    const name = translationGroupOf(fields);
    if (name) tally[name] = (tally[name] || 0) + 1;
  });

  return tally;
}

/**
 * Whether the store — a filled one — holds this gallery.
 *
 * Since the query asks for the mark, being in the map and being manga are the same
 * question, which is what makes the store a gate rather than a cache. This is the
 * one spelling of that question: isMarkedNow asks it here, so the cover badge, the
 * card's popover mark, the toolbar switch and the panels cannot come to different
 * conclusions about one gallery. They did once — membership here, and the map's
 * own value in the switch — and a gallery whose mark had been hand-set to an empty
 * string was manga to one and not to the other.
 *
 * @param galleryId - Gallery id to check
 * @returns True when the filled store holds the gallery
 */
export function storedIsManga(galleryId: string): boolean {
  // `?? false` is the null store: something it cannot answer is not a yes.
  return store?.has(String(galleryId)) ?? false;
}

/**
 * A matched gallery's links, as Stash holds them.
 *
 * Empty before the first answer and for a gallery the query did not return — a
 * list of nothing is the honest answer for both, and the shop row draws nothing
 * from it.
 *
 * @param galleryId - Gallery id whose links are read
 * @returns The gallery's URLs, or an empty list when unknown
 */
export function storedUrls(galleryId: string | null | undefined): string[] {
  return galleryId ? galleryUrls?.get(String(galleryId)) || [] : [];
}

/**
 * Whether this plugin's store holds a gallery — and, before it has answered, that it
 * does not know.
 *
 * The reader half's gate, and the reason asking costs nothing: the store is filled
 * from a query that filters on the manga mark *itself* (`refresh` below), so a
 * gallery in it is a gallery marked manga and a gallery without the mark is in
 * nobody's answer. Null is the third answer — before the first fetch — and it means
 * "not yet" rather than "no", which is what keeps a marked gallery from being drawn
 * on in the second before the answer arrives.
 *
 * @param galleryId - Gallery id to look up, or absent
 * @returns True or false once the store has answered, or null before that or without an id
 */
export const markedInStore = (
  galleryId: string | null | undefined
): boolean | null =>
  store === null || !galleryId ? null : storedIsManga(galleryId);

setMarkedLookup(markedInStore);
