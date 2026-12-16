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
   * its own mark for it instead. See NO_LANGUAGE in languages.ts.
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

/** One option in a field dropdown or filter list. */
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

/** What forwarding an operation returns; a link may map or subscribe to it */
export interface MangaToolsApolloObservable {
  map(fn: (result: unknown) => unknown): MangaToolsApolloObservable;
  subscribe?(observer: {
    next?(value: unknown): void;
    error?(error: unknown): void;
    complete?(): void;
  }): { unsubscribe(): void };
}

/** The constructor Apollo uses for link observables. */
export interface MangaToolsApolloObservableClass {
  new (
    subscriber: (observer: {
      next(value: unknown): void;
      error(error: unknown): void;
      complete(): void;
    }) => (() => void) | { unsubscribe(): void } | undefined
  ): MangaToolsApolloObservable;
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
  /** The list's own search text, when it has one */
  searchTerm?: string;
  clone(): MangaToolsFilterModel;
  makeQueryParameters(): string;
  /** The criteria as Stash's `findGalleries` filter input expects them */
  makeFilter?(): Record<string, unknown>;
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

/** The toast API Stash's `useToast` hook hands back. */
export interface MangaToolsToast {
  toast(item: { content: unknown; variant?: string; delay?: number }): void;
}

/**
 * What `PluginApi.hooks.useLightbox` hands back: a function that sets the
 * lightbox's own state.
 *
 * Only the parts this plugin sets are declared — the images it is to show, how
 * they are counted, and how many there are. `page` and `pageCallback` are here so a
 * paged opener's state can be cleared. Everything it does not pass is left as it was.
 */
export type MangaToolsLightboxShow = (props: {
  images?: unknown[];
  pageSize?: number;
  pages?: number;
  page?: number;
  pageCallback?: () => void;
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
  components: {
    Icon: ComponentType<Record<string, unknown>>;
    /** Native grid card, registered when the lazy Galleries chunk loads. */
    GridCard?: ComponentType<Record<string, unknown>>;
  };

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

  /** Lazy route chunks, for loading components they register. */
  loadableComponents?: {
    Galleries?: () => Promise<unknown>;
  };

  ReactDOM: {
    createPortal(
      children: ReactNode,
      container: Element,
      key?: string | number | null
    ): ReactPortal;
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
      Observable?: MangaToolsApolloObservableClass;
    };
    /** react-bootstrap: settings switches, the sidebar's button/collapse, the modal */
    Bootstrap: {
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
      /** The base of Stash's native tag chips and the shop links in the details block. */
      Badge: ComponentType<Record<string, unknown>>;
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
      /** The router's link, for the plugin card's settings link. */
      NavLink?: ComponentType<Record<string, unknown>>;
    };
    /** react-select as a namespace import: the component is its default export */
    ReactSelect: { default?: unknown; Select?: unknown };
  };

  utils: {
    /** Loads lazy route chunks so their registered components exist. */
    loadComponents?(components: Array<() => Promise<unknown>>): Promise<void>;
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
   * Stash's own hooks: the lightbox handle the reader's bridge needs, and the
   * toast API the settings failure notice uses.
   */
  hooks: {
    useLightbox(
      state?: unknown,
      chapters?: MangaToolsChapterEntry[]
    ): MangaToolsLightboxShow;
    /** Stash's toast API; optional, since an older Stash may not expose it. */
    useToast?(): MangaToolsToast;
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
