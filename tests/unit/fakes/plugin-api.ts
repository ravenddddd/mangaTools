/**
 * Stash's plugin API, as much of it as a surface needs to render.
 *
 * The plugin reaches Stash's React, Bootstrap, Font Awesome and Intl through
 * `window.PluginApi`; a test that renders one of its surfaces has to answer for
 * every one of those.
 *
 * Bootstrap components come from the real `react-bootstrap` package, pinned to
 * Stash's 1.6.6 version, for authentic markup and classes. Interaction pieces
 * whose portals and transitions jsdom cannot mirror (`Modal`, `Collapse`,
 * `Overlay`, `Popover`, `Nav`) stay simplified `x-*` markers. Other markers are
 * custom elements whose props are readable off the DOM node. Markers are
 * lowercase on purpose: React treats an unknown capitalised type as a tag name
 * too, and `<Button>` would lower-case to a real `<button>`.
 *
 * Installed on import, merging into whatever the setup file put there, so a
 * file's import order decides nothing.
 */
import * as React from "react";
import * as ReactBootstrap from "react-bootstrap";
import { createPortal } from "react-dom";
import { setLocale } from "../../../src/i18n";

type Props = Record<string, unknown>;

/** A marker that renders as its tag with every prop it was given */
const wrapper = (tag: string) =>
  function Marker(props: Props): React.ReactElement {
    return React.createElement(tag, props);
  };

const XModal = Object.assign(wrapper("x-modal"), {
  Body: wrapper("x-modal-body"),
  Footer: wrapper("x-modal-footer"),
  Header: wrapper("x-modal-header"),
});

type FakeObserver<T> = {
  next(value: T): void;
  error(error: unknown): void;
  complete(): void;
};

type FakeSubscription = { unsubscribe(): void };
type FakeTeardown = (() => void) | FakeSubscription | undefined;

/** A minimal Apollo-style Observable for testing link success and failure. */
export class FakeObservable<T = unknown> {
  private subscriber: (observer: FakeObserver<T>) => FakeTeardown;

  constructor(subscriber: (observer: FakeObserver<T>) => FakeTeardown) {
    this.subscriber = subscriber;
  }

  subscribe(observer: Partial<FakeObserver<T>>): FakeSubscription {
    let closed = false;
    let cleanup: FakeTeardown;
    const runCleanup = () => {
      if (typeof cleanup === "function") cleanup();
      else cleanup?.unsubscribe();
    };
    const safe: FakeObserver<T> = {
      next: (value) => {
        if (!closed) observer.next?.(value);
      },
      error: (err) => {
        if (closed) return;
        closed = true;
        observer.error?.(err);
        runCleanup();
      },
      complete: () => {
        if (closed) return;
        closed = true;
        observer.complete?.();
        runCleanup();
      },
    };
    cleanup = this.subscriber(safe);
    return {
      unsubscribe: () => {
        if (closed) return;
        closed = true;
        runCleanup();
      },
    };
  }

  map<R>(fn: (value: T) => R): FakeObservable<R> {
    return new FakeObservable<R>((observer) =>
      this.subscribe({
        next: (value) => observer.next(fn(value)),
        error: (err) => observer.error(err),
        complete: () => observer.complete(),
      })
    );
  }
}

/** What a test may write to: the UI locale, and anything it wants to read back */
const pluginState = { currentLocale: "en-US" };
export const PluginState: { currentLocale: string } = {
  get currentLocale() {
    return pluginState.currentLocale;
  },
  set currentLocale(next: string) {
    pluginState.currentLocale = next;
    setLocale(next);
  },
};

/**
 * The plugin's select, as a native one.
 *
 * react-select's value is an option object and its onChange hands one back; that
 * is kept, so the call sites under test are the real ones. Everything else it
 * needs from react-select — a menu portal, search, clear — has no meaning for a
 * test that only wants to choose a value.
 *
 * **Typing cannot be expressed by a native select**, and one field is a text box
 * in a select's clothing (the translation group: every keystroke is a write). So
 * the element carries a `mangaInputChange` function a test calls to act as the
 * keystroke, with react-select's own `{ action: "input-change" }` metadata. It
 * is the only seam here that is not the DOM's.
 */
function SelectControl(props: {
  inputId?: string;
  className?: string;
  options?: { value: string; label: string }[];
  value?: { value: string } | { value: string }[] | null;
  isDisabled?: boolean;
  isMulti?: boolean;
  placeholder?: string;
  onChange?: (option: unknown) => void;
  onInputChange?: (text: string, meta: { action: string }) => void;
}): React.ReactElement {
  const chosenOf = (value: string) =>
    (props.options || []).find((option) => option.value === value);

  return React.createElement(
    "select",
    {
      id: props.inputId,
      className: props.className,
      // A native select can show its placeholder, and the settings page's
      // multi-select is asserted on the wording ("All languages") that a reader
      // with no restriction sees.
      "data-placeholder": props.placeholder,
      disabled: props.isDisabled === true,
      multiple: props.isMulti === true,
      value: props.isMulti
        ? ((props.value as { value: string }[] | null) || []).map(
            (option) => option.value
          )
        : ((props.value as { value: string } | null)?.value ?? ""),
      ref: (element: HTMLSelectElement | null) => {
        if (!element) return;
        (
          element as unknown as { mangaInputChange?: (text: string) => void }
        ).mangaInputChange = (text: string) => {
          props.onInputChange?.(text, { action: "input-change" });
        };
      },
      onChange: (event: { target: HTMLSelectElement }) => {
        if (props.isMulti) {
          const chosen = [...event.target.selectedOptions]
            .map((option) => chosenOf(option.value))
            .filter(Boolean);
          props.onChange?.(chosen);
          return;
        }
        props.onChange?.(chosenOf(event.target.value) ?? null);
      },
    },
    React.createElement("option", { key: "", value: "" }, ""),
    (props.options || []).map((option) =>
      React.createElement(
        "option",
        { key: option.value, value: option.value },
        option.label
      )
    )
  );
}

const Bootstrap = {
  ...ReactBootstrap,
  // Test-simplified interaction components keep their marker shapes.
  Collapse: (props: Props) =>
    props.in ? React.createElement("x-collapse", props) : null,
  Modal: XModal,
  // A container prop is a portal target, as react-bootstrap's Overlay does.
  Overlay: (props: Props): React.ReactElement => {
    const { children, container, ...rest } = props;
    const overlay = React.createElement(
      "x-overlay",
      rest,
      children as React.ReactNode
    );
    return container instanceof Element
      ? (createPortal(overlay, container) as React.ReactElement)
      : overlay;
  },
  Popover: wrapper("x-popover"),
};

const FontAwesomeSolid = {
  faMinus: "faMinus",
  faPlus: "faPlus",
  faChevronDown: "faChevronDown",
  faChevronUp: "faChevronUp",
  faChevronRight: "faChevronRight",
  faCheckCircle: "faCheckCircle",
  faTimesCircle: "faTimesCircle",
  faBars: "faBars",
  faPause: "faPause",
  faPlay: "faPlay",
  faSearchMinus: "faSearchMinus",
  faExpand: "faExpand",
  faQuestionCircle: "faQuestionCircle",
  faLayerGroup: "faLayerGroup",
  faChessPawn: "faChessPawn",
  faChessKnight: "faChessKnight",
  faChessBoard: "faChessBoard",
  faM: "faM",
  faBookOpen: "faBookOpen",
  faFont: "faFont",
  faLanguage: "faLanguage",
  faSquare: "faSquare",
  faMask: "faMask",
  faTrashCan: "faTrashCan",
  faWandMagicSparkles: "faWandMagicSparkles",
  faInfoCircle: "faInfoCircle",
  faTimes: "faTimes",
  faWarning: "faWarning",
  faCog: "faCog",
  faCommentSlash: "faCommentSlash",
};

const FontAwesomeRegular = {
  faTimesCircle: "faTimesCircle(regular)",
  faSquare: "faSquare(regular)",
};

const instance = window as unknown as {
  PluginApi?: Record<string, unknown>;
};
instance.PluginApi = instance.PluginApi || {};
const api = instance.PluginApi;

/** A gallery as the store's query answers with one */
export interface FakeGallery {
  id: string;
  custom_fields?: { [key: string]: string };
  urls?: string[];
  /** Stash's own chapter rows, as the import's plan query asks for them */
  chapters?: { title: string; image_index: number }[];
  [key: string]: unknown;
}

/** What a query answers, per document: the gallery map, and the plugin config */
/** A page as the reader's own gallery query answers with one */
export interface FakeReaderPage {
  id: string;
  width?: number;
  height?: number;
  path?: string;
}

/** The gallery the reader's query answers with */
export interface FakeReaderGallery {
  id: string;
  title?: string;
  folder?: { path: string } | null;
  files?: { path: string }[];
  chapters?: { title: string; image_index: number }[];
  custom_fields?: { [key: string]: string };
  pages?: FakeReaderPage[];
}

export const answers: {
  galleries: FakeGallery[];
  pluginConfig: { [id: string]: unknown };
  readerGallery: FakeReaderGallery | null;
  /** The full filtered result the reader's filtered query answers with */
  readerFilteredGallery: FakeReaderGallery | null;
  /** The count the reader's revalidation asks about; null means "as many as the pages" */
  readerImageCount: number | null;
  /** Stash's configured default page size for gallery Images lists */
  galleryDefaultPageSize: number;
  /** Pages of a standalone image list, when testing image lightboxes */
  imageListPages: FakeReaderPage[] | null;
  /** The gallery as a set of files, for the physical-page mode */
  physicalGallery: {
    id: string;
    folderId: string;
    zipId: string;
    files: {
      fileId: string;
      imageId: string;
      path: string;
      width?: number;
      height?: number;
    }[];
  } | null;
  failQueries: boolean;
  /** Every write is refused, as a server that would not take it */
  failMutations: boolean;
  /** Page chunk queries reject, while the rest of GraphQL still answers */
  failPageQueries: boolean;
  /** What every page URL ends with, as Stash stamps its images; null for none */
  pageQuery: string | null;
  /** Which galleries each image belongs to, for the reader's image lookup */
  imageGalleries: { [imageId: string]: string[] };
  /** Card metadata answered for MangaToolsImageCards, by image id */
  imageCards: { [imageId: string]: Record<string, unknown> };
  /** Throw on a document the fake does not know, rather than answer `{}` */
  strict: boolean;
  /** Stash's configured Python Path, null when unset */
  pythonPath: string | null;
  /** The Stash server version the version query answers with */
  stashVersion: string | null;
  /** Holds the reader's gallery query open while pending */
  holdReaderGallery: Promise<void> | null;
  /**
   * The output a `runPluginOperation` mutation answers with, or a function
   * choosing it from the operation arguments.
   */
  pluginOperation:
    | unknown
    | ((args: { mode?: string; [key: string]: unknown }) => unknown);
} = {
  galleries: [],
  pluginConfig: {},
  readerGallery: null,
  readerFilteredGallery: null,
  readerImageCount: null,
  galleryDefaultPageSize: 40,
  imageListPages: null,
  physicalGallery: null,
  failQueries: false,
  failMutations: false,
  failPageQueries: false,
  pageQuery: null,
  imageGalleries: {},
  imageCards: {},
  strict: true,
  pythonPath: "",
  stashVersion: "v0.32.0",
  holdReaderGallery: null,
  pluginOperation: null,
};

/** The folder and zip file a physical gallery's scope is built from */
function physicalGalleryAnchor(): {
  folder: { id: string; path: string } | null;
  files: { id: string; path: string }[];
} {
  const gallery = answers.physicalGallery;
  const zipId = gallery?.zipId || "9001";
  return {
    folder: gallery
      ? { id: gallery.folderId || "0", path: "/data/comic" }
      : null,
    files: gallery
      ? [{ id: zipId, path: "/data/comic/" + zipId + ".zip" }]
      : [],
  };
}

/** Every query the plugin ran, with the document it ran */
export const queries: {
  text: string;
  variables?: unknown;
  fetchPolicy?: string;
}[] = [];

/**
 * Counts the queries whose document text includes the given needle.
 *
 * @param needle - Text to look for in the query document
 * @returns The number of matching queries
 */
export function countQueries(needle: string): number {
  return queries.filter((query) => query.text.includes(needle)).length;
}
/** Every mutation the plugin sent, with its variables */
export const mutations: { text: string; variables?: unknown }[] = [];

/** Every toast the plugin asked Stash to show */
export const toasts: {
  content: unknown;
  variant?: string;
  delay?: number;
}[] = [];

/** Every patch the plugin registered, in the order it did */
export const patches: {
  order: "before" | "instead" | "after";
  target: string;
  fn: unknown;
}[] = [];

const textOf = (document: unknown) => String(document);

/** The reader's gallery query answer for one list of pages */
function readerPayload(
  gallery: FakeReaderGallery | null | undefined,
  pages: FakeReaderPage[]
): unknown {
  const stamp = answers.pageQuery ? "?" + answers.pageQuery : "";
  const images = pages.map((page) => ({
    id: page.id,
    title: "",
    paths: { image: "/image/" + page.id + "/image" + stamp },
    visual_files: [
      {
        __typename: "ImageFile",
        path: page.path || "/data/" + page.id + ".jpg",
        width: page.width ?? 1000,
        height: page.height ?? 1500,
      },
    ],
    galleries: [
      {
        id: gallery?.id || "",
        title: gallery?.title || "",
        folder: gallery?.folder ?? null,
        studio: null,
        tags: [],
        performers: [],
      },
    ],
  }));
  return {
    data: {
      findGallery: {
        id: gallery?.id || "",
        files: gallery?.files || [],
        custom_fields: gallery?.custom_fields || {},
        // Stash's own chapter rows: the reader's gallery answer carries them,
        // and so does the map's answer, one server, one set of rows.
        chapters:
          gallery?.chapters ??
          answers.galleries.find(
            (known) => String(known.id) === String(gallery?.id)
          )?.chapters ??
          [],
      },
      pages: { images },
    },
  };
}

export const client = {
  /** Stash's own link chain, which the bulk dialog replaces with one of its own */
  link: { __previous: true } as unknown,
  setLink(next: unknown): void {
    client.link = next;
  },
  query(options: {
    query: unknown;
    variables?: unknown;
    fetchPolicy?: string;
  }): Promise<unknown> {
    const text = textOf(options.query);
    queries.push({
      text,
      variables: options.variables,
      fetchPolicy: options.fetchPolicy,
    });
    if (answers.failQueries) return Promise.reject(new Error("no answer"));
    const reply = (payload: unknown): Promise<unknown> =>
      answers.holdReaderGallery
        ? answers.holdReaderGallery.then(() => payload)
        : Promise.resolve(payload);

    if (text.includes("MangaReaderDefaultFilters")) {
      return Promise.resolve({
        data: {
          configuration: {
            ui: {
              defaultFilters: {
                gallery_images: {
                  find_filter: {
                    per_page: answers.galleryDefaultPageSize,
                    sort: "path",
                    direction: "ASC",
                  },
                },
              },
            },
          },
        },
      });
    }
    if (text.includes("MangaReaderPhysicalIndex")) {
      const gallery = answers.physicalGallery;
      const images = new Map<string, unknown>();
      for (const file of gallery?.files || []) {
        const existing = images.get(file.imageId) as
          | {
              id: string;
              title: string;
              paths: { image: string };
              visual_files: unknown[];
            }
          | undefined;
        const image = existing || {
          id: file.imageId,
          title: "",
          paths: { image: "/image/" + file.imageId + "/image" },
          visual_files: [],
        };
        image.visual_files.push({
          __typename: "ImageFile",
          id: file.fileId,
          path: file.path,
          width: file.width ?? 1000,
          height: file.height ?? 1500,
          parent_folder: { id: gallery?.folderId || "0" },
          zip_file: { id: gallery?.zipId || "9001" },
        });
        images.set(file.imageId, image);
      }
      return reply({
        data: {
          findGallery: gallery
            ? {
                id: gallery.id,
                ...physicalGalleryAnchor(),
                custom_fields: answers.readerGallery?.custom_fields || {},
                chapters: answers.readerGallery?.chapters || [],
              }
            : null,
          all: { images: [...images.values()] },
        },
      });
    }
    if (text.includes("MangaReaderGalleryIndex")) {
      const gallery = answers.readerFilteredGallery ?? answers.readerGallery;
      const filter = (options.variables as { filter?: { sort?: string } })
        ?.filter;
      const pages = gallery?.pages || [];
      const ordered =
        filter?.sort && filter.sort !== "path" ? [...pages].reverse() : pages;
      return reply(readerPayload(gallery, ordered));
    }
    if (text.includes("MangaReaderGalleryPage")) {
      if (answers.failPageQueries) {
        return Promise.reject(new Error("page chunk failed"));
      }
      const vars = options.variables as
        | {
            filter?: { page?: number; per_page?: number; sort?: string };
          }
        | undefined;
      const page = Number(vars?.filter?.page ?? 1);
      const perPage = Number(vars?.filter?.per_page ?? 40);
      const source =
        answers.imageListPages ??
        answers.readerFilteredGallery?.pages ??
        answers.readerGallery?.pages ??
        [];
      const ordered =
        vars?.filter?.sort && vars.filter.sort !== "path"
          ? [...source].reverse()
          : source;
      const slice =
        perPage > 0
          ? ordered.slice((page - 1) * perPage, page * perPage)
          : ordered;
      const gallery = answers.imageListPages
        ? answers.readerGallery
        : (answers.readerFilteredGallery ?? answers.readerGallery);
      const payload = readerPayload(gallery, slice) as {
        data: { pages?: { images?: unknown[] } };
      };
      return reply({
        data: {
          pages: {
            count: ordered.length,
            images: payload.data.pages?.images || [],
          },
        },
      });
    }
    // The reader's revalidation asks for one number, not the gallery.
    if (text.includes("image_count")) {
      return Promise.resolve({
        data: {
          findGallery: {
            id: answers.readerGallery?.id || "",
            image_count:
              answers.readerImageCount ??
              answers.readerGallery?.pages?.length ??
              0,
          },
        },
      });
    }
    // The reader in physical-page mode: the gallery's scope, then its files.
    if (text.includes("MangaReaderPhysicalGallery")) {
      const gallery = answers.physicalGallery;
      return Promise.resolve({
        data: {
          findGallery: {
            id: gallery?.id || "",
            title: "",
            ...physicalGalleryAnchor(),
            custom_fields: answers.readerGallery?.custom_fields || {
              "plugin.mangaTools.manga": "true",
            },
            chapters: answers.readerGallery?.chapters || [],
          },
          byPath: {
            images: (gallery?.files || []).map((file) => ({
              id: file.imageId,
            })),
          },
        },
      });
    }
    if (text.includes("MangaToolsGalleryScope")) {
      return Promise.resolve({
        data: {
          findGallery: answers.physicalGallery ? physicalGalleryAnchor() : null,
        },
      });
    }
    if (text.includes("MangaToolsGalleryFileCount")) {
      return Promise.resolve({
        data: {
          findFiles: { count: answers.physicalGallery?.files.length ?? 0 },
        },
      });
    }
    if (text.includes("MangaToolsGalleryFiles")) {
      const gallery = answers.physicalGallery;
      const images = new Map<string, unknown>();
      for (const file of gallery?.files || []) {
        if (images.has(file.imageId)) continue;
        images.set(file.imageId, {
          id: file.imageId,
          title: "",
          paths: { image: "/image/" + file.imageId + "/image" },
          visual_files: (gallery?.files || [])
            .filter((entry) => entry.imageId === file.imageId)
            .map((entry) => ({
              __typename: "ImageFile",
              id: entry.fileId,
              path: entry.path,
              basename: entry.path.split("/").pop(),
              width: entry.width ?? 1000,
              height: entry.height ?? 1500,
              parent_folder: { id: gallery?.folderId || "0" },
              zip_file: { id: gallery?.zipId || "9001" },
            })),
        });
      }
      return Promise.resolve({
        data: { findImages: { images: [...images.values()] } },
      });
    }
    if (text.includes("MangaToolsImageCards")) {
      const ids = (options.variables as { ids?: string[] } | undefined)?.ids;
      const images = (ids || []).map((id) => {
        const known = answers.imageCards[id];
        return (
          known || {
            id,
            title: "Image " + id,
            paths: {
              image: "/image/" + id + "/image",
              thumbnail: "/thumb/" + id,
              preview: "/preview/" + id,
            },
            tags: [],
            performers: [],
            galleries: [],
            studio: null,
            organized: false,
            o_counter: 0,
          }
        );
      });
      return Promise.resolve({ data: { findImages: { images } } });
    }
    if (text.includes("MangaReaderFilteredGallery")) {
      const gallery = answers.readerFilteredGallery ?? answers.readerGallery;
      return reply(readerPayload(gallery, gallery?.pages || []));
    }
    if (text.includes("findGallery(")) {
      const gallery = answers.readerGallery;
      const sort = (options.variables as { sort?: string } | undefined)?.sort;
      // A list asked for in another order is another list: the answer follows the
      // request, so a reader that asks for the wrong order is visible in what it
      // draws rather than silently in step.
      const ordered =
        sort && sort !== "path"
          ? [...(gallery?.pages || [])].reverse()
          : gallery?.pages || [];
      return reply(readerPayload(gallery, ordered));
    }
    if (text.includes("findGalleries")) {
      return Promise.resolve({
        data: { findGalleries: { galleries: answers.galleries } },
      });
    }
    if (text.includes("MangaReaderImageGalleries")) {
      const id = (options.variables as { id?: unknown } | undefined)?.id;
      const galleries = (answers.imageGalleries[String(id)] || []).map(
        (galleryId) => ({ id: galleryId })
      );
      return Promise.resolve({ data: { findImage: { galleries } } });
    }
    if (text.includes("MangaToolsStashVersion")) {
      return Promise.resolve({
        data: { version: { version: answers.stashVersion } },
      });
    }
    if (text.includes("pythonPath")) {
      return Promise.resolve({
        data: {
          configuration: {
            general: { pythonPath: answers.pythonPath },
          },
        },
      });
    }
    if (text.includes("configuration")) {
      return Promise.resolve({
        data: { configuration: { plugins: answers.pluginConfig } },
      });
    }
    if (answers.strict) {
      throw new Error(
        "the fake does not know this query: " +
          text.slice(0, 60).replace(/s+/g, " ")
      );
    }
    return Promise.resolve({ data: {} });
  },
  mutate(options: {
    mutation: unknown;
    variables?: unknown;
  }): Promise<unknown> {
    if (answers.failMutations) {
      return Promise.reject(new Error("the write was refused"));
    }
    const text = textOf(options.mutation);
    mutations.push({ text, variables: options.variables });
    if (text.includes("runPluginOperation")) {
      const args =
        (
          options.variables as
            | { args?: { mode?: string; [key: string]: unknown } }
            | undefined
        )?.args ?? {};
      return Promise.resolve({
        data: {
          runPluginOperation:
            typeof answers.pluginOperation === "function"
              ? answers.pluginOperation(args)
              : answers.pluginOperation,
        },
      });
    }
    if (text.includes("configurePlugin")) {
      const vars = options.variables as
        | { plugin_id?: string; input?: { [key: string]: unknown } }
        | undefined;
      if (vars?.plugin_id && vars.input) {
        answers.pluginConfig = {
          ...answers.pluginConfig,
          [vars.plugin_id]: { ...vars.input },
        };
      }
    }
    return Promise.resolve({ data: {} });
  },
};

api.components = {
  ...(api.components as Record<string, unknown>),
  Icon: (props: Props): React.ReactElement => {
    const { className, icon: _icon, ...rest } = props;
    return React.createElement("svg", {
      ...rest,
      className:
        "svg-inline--fa fa-icon" + (className ? " " + String(className) : ""),
    });
  },
  GridCard: (props: Props): React.ReactElement =>
    React.createElement(
      "div",
      { className: String(props.className ?? "") + " grid-card" },
      React.createElement(
        "div",
        { className: "thumbnail-section" },
        props.image as React.ReactNode,
        props.overlays as React.ReactNode
      ),
      React.createElement(
        "div",
        { className: "card-section" },
        React.createElement(
          "h5",
          { className: "card-section-title flex-aligned" },
          props.title as React.ReactNode
        ),
        props.details as React.ReactNode
      ),
      props.popovers as React.ReactNode
    ),
};

/** The router's history, as the filter writes through it */
export const historyReplaces: {
  pathname?: string;
  search?: string;
  state?: unknown;
}[] = [];
export const fakeHistory = {
  location: { pathname: "/galleries", search: "", state: undefined as unknown },
  push(next: { pathname?: string; search?: string; state?: unknown }) {
    historyReplaces.push(next);
    Object.assign(fakeHistory.location, next);
  },
  replace(next: { pathname?: string; search?: string; state?: unknown }) {
    historyReplaces.push(next);
    Object.assign(fakeHistory.location, next);
  },
  listen: () => () => undefined,
};

api.libraries = {
  ...(api.libraries as Record<string, unknown>),
  Bootstrap,
  Intl: {
    useIntl: () => ({ locale: PluginState.currentLocale }),
  },
  FontAwesomeSolid,
  FontAwesomeRegular,
  // react-select is a namespace import whose default is the component. A real
  // `<select>` here, not a marker: the plugin's selects are how a value is picked,
  // and a test that cannot pick one cannot drive the paths that hang off it.
  ReactSelect: { default: SelectControl },
  ReactRouterDOM: {
    useHistory: () => fakeHistory,
    useLocation: () => fakeHistory.location,
    NavLink: (props: Props) =>
      React.createElement("a", {
        ...props,
        href: props.to ?? props.href,
      }),
  },
  Apollo: {
    // A document, not the text it was built from: a plugin that hands Apollo a
    // raw string gets a rejection with nothing useful in it.
    gql: (text: string) => ({ __document: text, toString: () => text }),
    // Enough of a link to compose a chain: the instance keeps its request, and
    // from() records the chain it was handed.
    ApolloLink: class FakeLink {
      request: (operation: unknown, forward: unknown) => unknown;
      constructor(request: (operation: unknown, forward: unknown) => unknown) {
        this.request = request;
      }
      static from(links: unknown[]) {
        return { __chain: links };
      }
    },
    Observable: FakeObservable,
  },
};

/** Every route the plugin registered, in order */
export const routes: { path: string; component: unknown }[] = [];

/** Stash's own event target, by name, as the plugin subscribes to it */
export const eventListeners: {
  [name: string]: ((event: unknown) => void)[];
} = {};

/** Every list handed to Stash's lightbox, as the bridge hands one over */
export const lightboxShows: unknown[] = [];

api.register = {
  ...(api.register as Record<string, unknown>),
  route: (path: string, component: unknown) => {
    routes.push({ path, component });
  },
};

api.hooks = {
  ...(api.hooks as Record<string, unknown>),
  useLightbox: () => (request: unknown) => {
    lightboxShows.push(request);
  },
  useToast: () => ({
    toast: (item: { content: unknown; variant?: string; delay?: number }) => {
      toasts.push(item);
    },
  }),
};

api.Event = {
  addEventListener(name: string, cb: (event: unknown) => void): void {
    if (!eventListeners[name]) eventListeners[name] = [];
    eventListeners[name].push(cb);
  },
};

api.patch = {
  before: (target: string, fn: unknown) =>
    patches.push({ order: "before", target, fn }),
  instead: (target: string, fn: unknown) =>
    patches.push({ order: "instead", target, fn }),
  after: (target: string, fn: unknown) =>
    patches.push({ order: "after", target, fn }),
};

api.utils = {
  ...(api.utils as Record<string, unknown>),
  StashService: {
    getClient: () => client,
  },
};

setLocale(PluginState.currentLocale);

export { Bootstrap, FontAwesomeRegular, FontAwesomeSolid };
