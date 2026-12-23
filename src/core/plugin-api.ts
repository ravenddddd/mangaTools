/**
 * Type declarations for the surfaces this plugin reaches into, plus the
 * accessors it uses to get hold of them.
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
 *
 * @packageDocumentation
 */
import type { ComponentType, ReactNode, ReactPortal } from "react";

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
  /** Echoes the code back when it cannot resolve it
   *
   * @param code - The BCP 47 code to name.
   * @returns The display name, or undefined when the code cannot be resolved.
   */
  of(code: string): string | undefined;
}

/** Its constructor. The locale list is ordered by preference. */
export interface MangaToolsDisplayNamesCtor {
  /** Creates a display-name resolver for the preferred locales.
   *
   * @param locales - The locale tags in order of preference.
   * @param options - The display-name options, selecting the language type.
   */
  new (
    locales: string[],
    options: { type: "language" }
  ): MangaToolsDisplayNames;
}

/** Result of MangaTools.describe() */
export interface MangaToolsDescription {
  /** A canonical code from LANGUAGES, or the raw value for an unknown one */
  code: string;
  /** null for values the table does not recognise */
  flag: string | null;
  /** The display name in the requested locale, or the raw code when unknown */
  name: string;
  /** Whether the code is in the language table */
  known: boolean;
}

/** One option in a field dropdown or filter list. */
export interface MangaToolsOption {
  /** The canonical language code this option selects */
  value: string;
  /** The localised language name */
  label: string;
  /** The flag-icons country code, or null when there is no flag */
  flag: string | null;
}

/** The usual language of one translation group */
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
 *
 * @returns For each group key, that group's usual language.
 */
export interface MangaToolsUsualLanguageMap {
  [key: string]: MangaToolsUsualLanguage;
}

/**
 * A gallery's custom_fields, as Stash's GraphQL Map scalar gives it: string keys,
 * arbitrary values. This plugin only ever writes strings, but it does not get to
 * decide what is already in there.
 *
 * @returns The value stored under each custom field name.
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
  /** Whether the filter asks for any language, none, or uses the two lists */
  modifier: "" | "any" | "none";
  /** Language codes the gallery must carry */
  included: string[];
  /** Language codes the gallery must not carry */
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

/** What react-intl's useIntl() gives us — only the fields this plugin touches */
export interface MangaToolsIntl {
  /** The active react-intl locale */
  locale: string;
  /**
   * Formats one localized message.
   *
   * @param descriptor - Message id and fallback text
   * @param values - Values substituted into the message
   * @returns The formatted message
   */
  formatMessage(
    descriptor: { id: string; defaultMessage?: string },
    /**
     * Values substituted into the message.
     *
     * @returns For each placeholder name, the value substituted for it.
     */
    values?: { [name: string]: unknown }
  ): string;
  /** The line above an image list uses the locale's own digits and separators.
   *
   * @param value - The number to format.
   * @returns The number formatted for the active locale.
   */
  formatNumber(value: number): string;
}

/** The slice of the Apollo client this plugin uses */
export interface MangaToolsApolloClient {
  /** Runs one GraphQL query.
   *
   * @param options - The query document, variables and fetch policy.
   * @returns The query result with its response data.
   */
  query(options: {
    query: unknown;
    /**
     * Variables for parameterised queries: ids, pagination, filters. The store
     * and settings queries take none.
     */
    variables?: Record<string, unknown>;
    fetchPolicy?: string;
  }): Promise<{
    /**
     * The GraphQL response data
     *
     * @returns For each response key, its value.
     */
    data?: { [key: string]: unknown };
  }>;

  /**
   * A mutation, which Apollo also writes into its cache, whatever the mutation
   * asks for. The plugin's own mutations ask for as little as they can: see
   * `MARK_QUERY_TEXT` in `core/mark.ts`.
   *
   * @param options - The mutation document and its variables.
   * @returns The mutation result with its response data.
   */
  mutate(options: {
    mutation: unknown;
    variables?: Record<string, unknown>;
  }): Promise<{
    /**
     * The GraphQL response data
     *
     * @returns For each response key, its value.
     */
    data?: { [key: string]: unknown };
  }>;

  /** The current link chain — read before replacing it (see setLink below) */
  link: unknown;
  /** Apollo's own API for replacing the link chain after the client exists
   *
   * @param link - The replacement Apollo link chain.
   */
  setLink(link: unknown): void;
}

/** Minimal shape of an operation as it passes through an Apollo link */
export interface MangaToolsApolloOperation {
  /** The GraphQL document being sent */
  query: unknown;
  /** The operation's variables */
  variables: Record<string, unknown>;
}

/** What forwarding an operation returns; a link can subscribe to it */
export interface MangaToolsApolloObservable {
  /** Subscribes to the observable's values and completion.
   *
   * @param observer - Callbacks for values, errors and completion.
   * @returns A subscription whose `unsubscribe` stops receiving values.
   */
  subscribe(observer: {
    next?(value: unknown): void;
    error?(error: unknown): void;
    complete?(): void;
  }): {
    /** Stops receiving values. */
    unsubscribe(): void;
  };
}

/** The constructor Apollo uses for link observables. */
export interface MangaToolsApolloObservableClass {
  /** Creates an observable from its subscriber function.
   *
   * @param subscriber - Receives the observer and returns the teardown.
   * @returns For the `subscriber` callback, the teardown as a function, subscription or undefined.
   */
  new (
    subscriber: (observer: {
      next(value: unknown): void;
      error(error: unknown): void;
      complete(): void;
    }) => (() => void) | { unsubscribe(): void } | undefined
  ): MangaToolsApolloObservable;
}

/** What a link calls to pass the operation further down the chain
 *
 * @param operation - The operation to forward.
 * @returns The observable of the forwarded operation's result.
 */
export type MangaToolsApolloForward = (
  operation: MangaToolsApolloOperation
) => MangaToolsApolloObservable;

/**
 * ApolloLink's static side. Only the two entry points this plugin uses are
 * declared: `new ApolloLink(fn)` builds a single link, and
 * `ApolloLink.from([...])` composes a chain.
 */
export interface MangaToolsApolloLinkClass {
  /** Creates a link from its request handler.
   *
   * @param request - Handles each operation and forwards it down the chain.
   * @returns For the `request` callback, the observable that delivers the operation's result.
   */
  new (
    request: (
      operation: MangaToolsApolloOperation,
      forward: MangaToolsApolloForward
    ) => MangaToolsApolloObservable
  ): unknown;

  /** Composes links into one chain.
   *
   * @param links - The links to compose.
   * @returns The composed link chain.
   */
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
  /** The custom field name being matched */
  field: string;
  /** The values the condition compares against */
  value?: unknown[];
  /** The CriterionModifier name, such as EQUALS or NOT_NULL */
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
  /** The option that identifies this criterion */
  criterionOption?: {
    /** The option type that identifies this criterion */
    type?: string;
  };
  /** The custom-field conditions this criterion carries */
  value?: MangaToolsCustomFieldCondition[];
  /** How the criterion writes itself into the URL
   *
   * @returns The criterion type name and its encoded value.
   */
  toQueryParams?(): {
    /** The criterion type name in the query string */
    type: string;
    /** The criterion value encoded into the query string */
    value: unknown;
  };
}

/**
 * An entry of ListFilterOptions.criterionOptions — a factory for its criterion.
 *
 * Stash only ever reads `type` (to identify the criterion), `messageID` (the
 * card's label) and `makeCriterion` off these, which is what lets a plugin add
 * one without the class it would normally be built from.
 */
export interface MangaToolsCriterionOption {
  /** The criterion type this option stands for */
  type: string;
  /** The message id Stash uses as the card's label */
  messageID: string;
  /** Builds the criterion this option represents.
   *
   * @returns The criterion this option represents.
   */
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
  /** The criteria the current filter holds */
  criteria: MangaToolsFilterCriterion[];
  /** The options the filter dialog is built from */
  options?: {
    /** The criterion options the filter dialog offers */
    criterionOptions?: MangaToolsCriterionOption[];
  };
  /** The list's own search text, when it has one */
  searchTerm?: string;
  /** Copies the filter model for the dialog's working state.
   *
   * @returns A copy of the filter model.
   */
  clone(): MangaToolsFilterModel;
  /** Encodes the current criteria as a URL query string.
   *
   * @returns The criteria encoded as a URL query string.
   */
  makeQueryParameters(): string;
  /** The criteria as Stash's `findGalleries` filter input expects them
   *
   * @returns The criteria as a `findGalleries` filter input.
   */
  makeFilter?(): Record<string, unknown>;
}

/**
 * react-router v5's history, as used by Stash's own filter hook.
 *
 * `location.state` is the history entry's own state — the place Stash keeps its
 * sidebar sections' open/closed state, and which survives a reload.
 */
export interface MangaToolsHistory {
  /** The current history entry */
  location: {
    /** The entry's path */
    pathname?: string;
    /** The entry's query string */
    search?: string;
    /** The history entry's own state
     *
     * @returns For each state key, its stored value.
     */
    state?: { [key: string]: unknown };
  };
  /** Replaces the current history entry.
   *
   * @param location - The new entry's path, search and state.
   */
  replace(location: {
    pathname?: string;
    search?: string;
    /**
     * The new entry's own state.
     *
     * @returns For each state key, its stored value.
     */
    state?: { [key: string]: unknown };
  }): void;
}

/** The GraphQL document tag exposed by the plugin API.
 *
 * @param source - The GraphQL source text of the document.
 * @returns The GraphQL document built from the source.
 */
export type MangaToolsGql = (source: string) => unknown;

/**
 * A patch callback.
 *
 * `before` and `instead` are both handed the original arguments; `instead` has
 * `next()` appended, and what that returns is the original component — so for
 * those two the last argument is the component to fall back to (see originalFrom).
 * `after` is the odd one out: Stash appends the *rendered result* instead, and the
 * callback is expected to return it (see resultFrom).
 *
 * @param args - The arguments Stash passes to the patch callback.
 * @returns The value the patch callback produces.
 */
export type MangaToolsPatchFn = (...args: unknown[]) => unknown;

/** The toast API Stash's `useToast` hook hands back. */
export interface MangaToolsToast {
  /** Shows one toast notice.
   *
   * @param item - The toast content and optional variant and delay.
   */
  toast(item: { content: unknown; variant?: string; delay?: number }): void;
}

/**
 * What `PluginApi.hooks.useLightbox` hands back: a function that sets the
 * lightbox's own state.
 *
 * Only the parts this plugin sets are declared — the images it is to show, how
 * they are counted, and how many there are. `page` and `pageCallback` are here so a
 * paged opener's state can be cleared. Everything it does not pass is left as it was.
 *
 * @param props - The lightbox state fields to update.
 */
export type MangaToolsLightboxShow = (props: {
  images?: unknown[];
  /** Clears a loading spinner left by an earlier paged opener */
  isLoading?: boolean;
  pageSize?: number;
  pages?: number;
  page?: number;
  pageCallback?: () => void;
  totalCount?: number;
  initialIndex?: number;
  showNavigation?: boolean;
  /**
   * **The slideshow is stopped on the way in.** Stash lets a gallery card open
   * the lightbox with the slideshow already running (`autostartGallerySlideshow`,
   * opened straight from the galleries page, #7035): its provider keeps advancing
   * Stash's own carousel under whatever a plugin drew. The reader replaces the
   * carousel, so that timer is a hidden thing moving underneath it — and when it
   * crosses a page boundary Stash unmounts the display the reader's container lives
   * in. Sending both false is the takeover asking for a still carousel.
   */
  slideshowEnabled?: boolean;
  slideshowAutostart?: boolean;
}) => void;

/** The plugin API surface this build reaches into. */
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
    /** Stash's own Font Awesome icon wrapper */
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
    /** Registers one plugin page route.
     *
     * @param path - The absolute route path, e.g. `/plugins/mangaTools`.
     * @param component - The component rendered for the route.
     */
    route(
      path: string,
      component: ComponentType<Record<string, unknown>>
    ): void;
  };

  /** Lazy route chunks, for loading components they register. */
  loadableComponents: {
    /** Loads the lazy Galleries route chunk.
     *
     * @returns The lazy Galleries module once loaded.
     */
    Galleries?: () => Promise<unknown>;
  };

  /** `react-dom`, which Stash hands over */
  ReactDOM: {
    /** Renders a portal into another DOM container.
     *
     * @param children - The node to render into the portal.
     * @param container - The DOM container to render into.
     * @param key - The optional portal key.
     * @returns The portal rendering the children into the container.
     */
    createPortal(
      children: ReactNode,
      container: Element,
      key?: string | number | null
    ): ReactPortal;
    /** Flushes updates synchronously when a DOM measurement needs it.
     *
     * @param update - The update callback to flush.
     */
    flushSync(update: () => void): void;
  };
  /**
   * `react-dom/client`, which Stash hands over. Only `createRoot` is used:
   * the plugin mounts its components into hosts it creates, and one root per
   * host is required by React 18.
   */
  ReactDOMClient: {
    /** Creates a React root for a plugin-hosted container.
     *
     * @param container - The host element to mount the root into.
     * @returns The root, with `render` and `unmount` methods.
     */
    createRoot(container: Element): {
      /** Renders a node into the root.
       *
       * @param node - The React node to render.
       */
      render(node: ReactNode): void;
      /** Unmounts the root. */
      unmount(): void;
    };
  };

  /** Third-party libraries Stash exposes to plugins */
  libraries: {
    /** Apollo's document tag and link primitives */
    Apollo: {
      /** Builds a GraphQL document from its source text */
      gql: MangaToolsGql;
      /** ApolloLink's static side */
      ApolloLink: MangaToolsApolloLinkClass;
      /** The constructor for link observables */
      Observable: MangaToolsApolloObservableClass;
    };
    /** react-bootstrap: settings switches, the sidebar's button/collapse, the modal */
    Bootstrap: {
      /** react-bootstrap's Form components */
      Form: {
        /** The form switch */
        Switch: ComponentType<Record<string, unknown>>;
        /**
         * react-bootstrap's group and label, for a form laid out like Stash's own
         * rows (`form-group row`, then a `col-form-label`). Optional: only the
         * shop editor draws a form of its own.
         */
        Group?: ComponentType<Record<string, unknown>>;
        /** The form field's label */
        Label?: ComponentType<Record<string, unknown>>;
        /**
         * The form control, used `as="select"` for the one single-choice setting.
         * Optional because only that row needs it — Stash's own SelectSetting draws
         * the same thing, so a Stash that has one has both.
         */
        Control?: ComponentType<Record<string, unknown>>;
      };
      /** The react-bootstrap button */
      Button: ComponentType<Record<string, unknown>>;
      /** The base of Stash's native tag chips and the shop links in the details block. */
      Badge: ComponentType<Record<string, unknown>>;
      /** The collapsible panel used for the sidebar section */
      Collapse: ComponentType<Record<string, unknown>>;
      /**
       * react-bootstrap's tooltip pair, for the texts too long for a `title`
       * attribute (the shop editor's pattern hint, and a duplicate domain).
       * Optional: the code falls back to `title` when a Stash exposes neither.
       */
      OverlayTrigger?: ComponentType<Record<string, unknown>>;
      /** The controlled overlay behind the shop editor's add menu. */
      Overlay?: ComponentType<Record<string, unknown>>;
      /** The tooltip content shown by an OverlayTrigger */
      Tooltip?: ComponentType<Record<string, unknown>>;
      /** The popover pair, for the shop editor's "add" menu (react-bootstrap 1.x). */
      Popover?: ComponentType<Record<string, unknown>> & {
        Content?: ComponentType<Record<string, unknown>>;
      };
      /** Grid columns, for the same rows. */
      Row?: ComponentType<Record<string, unknown>>;
      /** A grid column, for the same rows */
      Col?: ComponentType<Record<string, unknown>>;
      /** The dialog, with react-bootstrap's static sub-components as properties */
      Modal: ComponentType<Record<string, unknown>> & {
        /** The dialog body */
        Body: ComponentType<Record<string, unknown>>;
        /** The dialog footer */
        Footer: ComponentType<Record<string, unknown>>;
      };
    };
    /** react-intl, as Stash exposes it */
    Intl: {
      /** Reads the current react-intl context.
       *
       * @returns The current react-intl context.
       */
      useIntl(): MangaToolsIntl;
    };
    /** FontAwesome's icon definitions, looked up by name
     *
     * @returns For each icon name, its icon definition.
     */
    FontAwesomeSolid?: { [iconName: string]: unknown };
    /** FontAwesome's regular icon definitions, looked up by name
     *
     * @returns For each icon name, its icon definition.
     */
    FontAwesomeRegular?: { [iconName: string]: unknown };
    /** react-router-dom, used to push the filter URL the way Stash itself does */
    ReactRouterDOM: {
      /** Returns the router history.
       *
       * @returns The router history.
       */
      useHistory(): MangaToolsHistory;
      /** The router's link, for the plugin card's settings link. */
      NavLink?: ComponentType<Record<string, unknown>>;
    };
    /** react-select as a namespace import: the component is its default export */
    ReactSelect: {
      /** The react-select component, which is its default export */
      default: ComponentType<Record<string, unknown>>;
    };
  };

  /** Utility helpers Stash exposes to plugins */
  utils: {
    /** Loads lazy route chunks so their registered components exist.
     *
     * @param components - The chunk loaders to await.
     * @returns Resolves when the chunks have loaded; each loader resolves to its chunk.
     */
    loadComponents(components: Array<() => Promise<unknown>>): Promise<void>;
    /** Access to Stash's GraphQL service */
    StashService: {
      /** Returns Stash's shared Apollo client.
       *
       * @returns Stash's shared Apollo client.
       */
      getClient(): MangaToolsApolloClient;
    };
  };

  /** Stash's plugin event bus */
  Event: {
    /** Listens for one of Stash's plugin events.
     *
     * @param name - The event name to listen for.
     * @param callback - Invoked with each event's payload.
     */
    addEventListener(name: string, callback: (event: unknown) => void): void;
  };

  /**
   * Stash's own hooks: the lightbox handle the reader's bridge needs, and the
   * toast API the settings failure notice uses.
   */
  hooks: {
    /** Returns the lightbox state setter.
     *
     * @param state - The initial lightbox state, if any.
     * @returns The function that sets the lightbox state.
     */
    useLightbox(state?: unknown): MangaToolsLightboxShow;
    /** Stash's toast API
     *
     * @returns The toast API.
     */
    useToast(): MangaToolsToast;
  };

  /** Component patching hooks */
  patch: {
    /**
     * Observes a registered component's arguments. The callback receives the
     * arguments and must return the arguments to pass on — returning them
     * unchanged renders nothing differently, which is how the plugin reads
     * GalleryList's selection without affecting it.
     *
     * @param target - The name of the component to patch.
     * @param fn - The patch callback receiving and returning the arguments.
     */
    before(target: string, fn: MangaToolsPatchFn): void;
    /** Replaces a registered component's render.
     *
     * @param target - The name of the component to patch.
     * @param fn - The replacement render callback.
     */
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
     *
     * @param target - The name of the component to patch.
     * @param fn - The callback receiving the arguments and rendered result.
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
 * Reads Stash's PluginApi when it is already there.
 *
 * For callers that resolve it lazily at call time, such as the React module
 * wrappers, which may be imported before Stash assigns it.
 *
 * @returns Stash's PluginApi, or undefined before it is assigned or without a window
 */
export function pluginApi(): IPluginApi | undefined {
  if (typeof window === "undefined") return undefined;
  return window.PluginApi;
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
 *
 * @returns Stash's PluginApi.
 */
export function requirePluginApi(): IPluginApi {
  const api = pluginApi();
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
 *
 * @param text - The GraphQL source text to turn into a document.
 * @returns The GraphQL document built from the source.
 */
export function gqlDoc(text: string): unknown {
  return requirePluginApi().libraries.Apollo.gql(text);
}
