/**
 * The reader's world in jsdom: Stash's lightbox markup and a way to wait for a
 * pass. Only what the reader actually reads is reproduced (the counter, the
 * carousel's `left`, the current and neighbouring slides); drawing every slide
 * would model a page Stash never renders.
 */
import {
  answers,
  queries,
  type FakeReaderGallery,
  type FakeReaderPage,
} from "../unit/fakes/plugin-api";
import {
  defaultProfile,
  parseReaderSettings,
  readSettings,
  turnsLeft,
} from "../../src/core/settings/reader";
import { install } from "../../src/features/lightbox/reader";
import { isScenePath } from "../../src/core/location";
import { reader } from "../../src/features/lightbox/reader-state";
import {
  publishImageListProps,
  resetImageListCapture,
  wrapImageListFilterHook,
} from "../../src/features/lightbox/stash/image-list";
import { storeOf } from "../unit/fakes/store";
import { emit } from "../../src/core/store";
import { settings } from "../../src/core/settings";
import { filterModel } from "./filter-model";
import { vi } from "vitest";

export interface LightboxBox {
  lightbox: HTMLElement;
  counter: HTMLElement;
  carousel: HTMLElement;
  navLeft: HTMLElement;
  navRight: HTMLElement;
}

/**
 * Stash's lightbox: a display holding two chevrons and a carousel slid by `left`,
 * a header holding the counter, and a footer.
 *
 * `ids` is which image each slide names; only the current slide and its
 * neighbours are drawn, as Stash draws them.
 */
export function buildLightbox(
  current = 1,
  total = 5,
  ids: string[] = [],
  fragments: (string | null)[] = []
): LightboxBox {
  const lightbox = document.createElement("div");
  lightbox.className = "Lightbox";

  const display = document.createElement("div");
  display.className = "Lightbox-display";

  const nav = (icon: string) => {
    const button = document.createElement("button");
    button.className = "Lightbox-navbutton d-none d-lg-block btn btn-link";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.dataset.icon = icon;
    button.appendChild(svg);
    return button;
  };

  const navLeft = nav("chevron-left");
  const navRight = nav("chevron-right");

  const carousel = document.createElement("div");
  carousel.className = "Lightbox-carousel";
  // This is the whole of how the reader knows where the lightbox is.
  carousel.style.left = (current - 1) * -100 + "vw";

  for (let at = 0; at < total; at++) {
    const slide = document.createElement("div");
    slide.className = "Lightbox-carousel-image";
    if (ids[at] && Math.abs(at - (current - 1)) <= 1) {
      const img = document.createElement("img");
      // The fragment is what tells two occurrences of one image apart; the reader
      // reads it to find the exact page the lightbox is showing.
      img.src =
        "/image/" +
        ids[at] +
        "/image?t=1" +
        (fragments[at] ? "#" + fragments[at] : "");
      slide.appendChild(img);
    }
    carousel.appendChild(slide);
  }

  display.appendChild(navLeft);
  display.appendChild(carousel);
  display.appendChild(navRight);

  const header = document.createElement("div");
  header.className = "Lightbox-header";
  const indicator = document.createElement("div");
  indicator.className = "Lightbox-header-indicator";
  const counter = document.createElement("b");
  counter.textContent = `${current} / ${total}`;
  indicator.appendChild(counter);
  header.appendChild(indicator);

  const footer = document.createElement("div");
  footer.className = "Lightbox-footer";
  const footerCenter = document.createElement("div");
  footerCenter.className = "Lightbox-footer-center";
  const imageLink = document.createElement("a");
  imageLink.className = "image-link";
  imageLink.setAttribute("href", "/images/" + (ids[current - 1] || ""));
  footerCenter.appendChild(imageLink);
  footer.appendChild(footerCenter);

  lightbox.appendChild(display);
  lightbox.appendChild(header);
  lightbox.appendChild(footer);
  document.body.appendChild(lightbox);

  return { lightbox, counter, carousel, navLeft, navRight };
}

/** The gallery the reader's query answers with, from a list of page ids */
export function galleryOf(
  id: string,
  ids: string[],
  extra: Partial<FakeReaderGallery> = {}
): void {
  answers.readerGallery = {
    id,
    ...extra,
    pages: ids.map((pageId): FakeReaderPage => ({ id: pageId })),
  };
}

/**
 * Waits for the reader's passes to settle.
 *
 * Its work is a promise chain behind a MutationObserver, and jsdom delivers
 * observer callbacks as microtasks — a macrotask is what lets all of it run.
 */
export function settle(ms = 50): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Runs one dispatch, settles the reader, and returns the keys pressed meanwhile. */
export async function keysAfter(dispatch: () => void): Promise<string[]> {
  const keys: string[] = [];
  const onKey = (event: KeyboardEvent) => keys.push(event.key);
  document.addEventListener("keydown", onKey);
  try {
    dispatch();
    await settle();
    return keys;
  } finally {
    document.removeEventListener("keydown", onKey);
  }
}

/** The container the reader draws in, if it is drawing */
export function container(): HTMLElement | null {
  return document.querySelector(".manga-reader-spread");
}

/** The pages the reader drew, by image URL */
export function drawn(): string[] {
  return [...document.querySelectorAll(".manga-reader-spread img")].map(
    (img) => img.getAttribute("src") || ""
  );
}

/** Page-chunk queries the fake client was asked for. */
export function pageQueries() {
  return queries.filter((query) =>
    query.text.includes("MangaReaderGalleryPage")
  );
}

/** Stash's scene galleries pane, with the single-gallery viewer grid. */
export function buildSceneGalleryPane(image?: HTMLElement): HTMLElement {
  const pane = document.createElement("div");
  pane.className = "tab-pane";
  pane.innerHTML =
    '<div class="scene-galleries"></div><div class="gallery"></div>';
  if (image) pane.querySelector(".gallery")?.appendChild(image);
  return pane;
}

/** Whether the reader has been started in this file */
let started = false;

/**
 * Stores the reading settings the reader reads, in the shape it reads them.
 *
 * One set per way of reading, as the panel keeps them; the mode is what chooses
 * between them, so a section that wants a pair sets it here before the lightbox
 * is built.
 */
export function setReadingMode(
  mode: "single" | "double" | "scroll",
  profile: Record<string, unknown> = {}
): void {
  const profiles: { [name: string]: unknown } = {};
  for (const name of ["single", "double", "scroll"] as const) {
    profiles[name] = {
      ...defaultProfile(name),
      ...(name === mode ? profile : {}),
    };
  }
  settings.readerSettings = parseReaderSettings(
    JSON.stringify({ readingMode: mode, profiles })
  );
}

/** A filtered gallery list captured from Stash's ImageList and FilteredImageList */
export interface ReaderFilteredList {
  /** The full filtered result, in list order */
  pages: FakeReaderPage[];
  /** The raw filter Stash handed ImageList */
  filter: unknown;
  /** The effective filter Stash's query used */
  effectiveFilter: unknown;
  /** Images on the Stash list page the lightbox opened from; defaults to the carousel ids */
  images?: Array<{ id: string }>;
  /** The filtered total Stash reports */
  totalCount: number;
  /** Stash's page change callback */
  onChangePage?: (page: number) => void;
}

export interface ReaderOptions {
  galleryId?: string;
  ids?: string[];
  at?: number;
  total?: number;
  mode?: "single" | "double" | "scroll";
  /** Settings for the mode in hand, overriding its defaults */
  profile?: Record<string, unknown>;
  /** The address bar's query, which the reader reads the order from */
  search?: string;
  /**
   * Opens from a gallery card on the list instead of the gallery page: the card
   * shape and the click or key press that activates it.
   */
  card?: {
    /** Which of Stash's gallery card shapes to build; defaults to grid */
    kind?: "grid" | "wall";
    /** Selector of the control inside the card to click */
    click?: string;
    /** Key to press on the card itself instead of clicking a control */
    key?: string;
  };
  /** What the counter says, when a section wants one that cannot be parsed */
  counterText?: string;
  /** Whether the store marks the gallery as manga — true unless a section says not */
  marked?: boolean;
  /** The gallery's custom fields, as the server carries them */
  customFields?: { [key: string]: string };
  /** Fails the reader's own query after the store has answered */
  failReaderQuery?: boolean;
  /** The gallery's files, which is what the physical-page mode reads */
  physical?: { fileId: string; imageId: string }[];
  /** The occurrences Stash's lightbox was handed, one per page */
  fragments?: (string | null)[];
  /** A carousel showing only one page or filtered subset of the gallery */
  carousel?: { ids: string[]; current: number; total?: number };
  /** The page's path, overriding the gallery route startReader would build */
  path?: string;
  /** Starts as the bridge does for a canonical Chapters-tab opening */
  canonicalOpening?: boolean;
  /** Captures a filtered Images-tab list before the lightbox is built */
  filtered?: ReaderFilteredList;
  /** Captures a standalone image list page before the lightbox is built */
  standalone?: {
    images: unknown[];
    filter: unknown;
    effectiveFilter?: unknown;
    currentPage: number;
    itemsPerPage: number;
    totalCount: number;
    /** Stash's page change callback */
    onChangePage?: (page: number) => void;
  };
  /** All pages of a standalone image list, for the fake page query */
  imageListPages?: { id: string; width?: number; height?: number }[];
}

export interface ReaderWorld {
  box: LightboxBox;
  container: HTMLElement | null;
  drawn: string[];
}

/**
 * Options for opening a reader from a paged standalone image list.
 *
 * @param currentPage - Page the lightbox is on
 * @param itemsPerPage - Size of one list page, which is also the chunk size
 * @param totalCount - Images in the whole filtered list
 * @param onChangePage - Stash's page change callback, when the list clears it
 * @returns Options to pass to `startReader`
 */
export function standaloneOptions(
  currentPage = 1,
  itemsPerPage = 2,
  totalCount = 4,
  onChangePage?: (page: number) => void
) {
  const all = Array.from({ length: totalCount }, (_, index) => ({
    id: String(index + 1),
  }));
  const start = (currentPage - 1) * itemsPerPage;
  const images = all.slice(start, start + itemsPerPage);
  const filter = {
    currentPage,
    itemsPerPage,
    sortBy: "path",
    sortDirection: "ASC",
  };
  return {
    ids: images.map((image) => image.id),
    path: "/images",
    counterText: `${start + 1} / ${totalCount}`,
    imageListPages: all,
    standalone: {
      images,
      filter: filterModel(filter),
      effectiveFilter: filterModel({ ...filter, galleryId: "" }),
      currentPage,
      itemsPerPage,
      totalCount,
      ...(onChangePage ? { onChangePage } : {}),
    },
  };
}

/**
 * A lightbox on a gallery page, with the reader started and given time to draw.
 *
 * The reader is started once per file: its observer and its module state are
 * process-wide, and a second `install()` would be a second observer answering the
 * same mutations. Each call resets the page and builds a fresh lightbox, which is
 * what the reader expects a navigation to look like.
 */
export async function startReader(
  options: ReaderOptions = {}
): Promise<ReaderWorld> {
  const {
    galleryId = "7",
    ids = [],
    at = 1,
    total = ids.length || 5,
    mode,
    search = "",
  } = options;

  document.body.innerHTML = "";
  resetImageListCapture();
  // The reader's settings panel changes settings that the app has already read.
  settings.settingsLoaded = true;
  const route =
    options.path ??
    (options.standalone
      ? "/images"
      : options.card
        ? "/galleries"
        : "/galleries/" + galleryId);
  window.history.replaceState({}, "", route + (search || ""));
  if (isScenePath(route)) {
    document.body.appendChild(buildSceneGalleryPane());
  }
  const customFields =
    options.marked === false
      ? { ...options.customFields }
      : { "plugin.mangaTools.manga": "true", ...options.customFields };
  answers.readerGallery = {
    id: galleryId,
    custom_fields: customFields,
    pages: ids.map((id): FakeReaderPage => ({ id })),
  };
  answers.readerFilteredGallery = null;
  if (options.filtered) {
    const filtered = options.filtered;
    answers.readerFilteredGallery = {
      ...answers.readerGallery,
      pages: filtered.pages,
    };
    const images =
      filtered.images ??
      (options.carousel?.ids ?? []).map((id) => ({ id: String(id) }));
    publishImageListProps({
      filter: filtered.filter,
      images,
      totalCount: filtered.totalCount,
      onChangePage: filtered.onChangePage,
    });
    const hook = wrapImageListFilterHook(() => filtered.effectiveFilter);
    hook(filtered.filter);
  }
  if (options.marked !== false) {
    // The reader draws for a gallery the server says is manga; that answer is the
    // store, so it has to be in place before the lightbox is looked at.
    await storeOf([{ id: galleryId, custom_fields: customFields }]);
  }
  if (options.physical) {
    answers.physicalGallery = {
      id: galleryId,
      folderId: "0",
      zipId: "9001",
      files: options.physical.map((file) => ({
        fileId: file.fileId,
        imageId: file.imageId,
        path: "/data/comic/" + file.fileId + ".jpg",
      })),
    };
  }
  if (options.failReaderQuery) answers.failQueries = true;
  setReadingMode(mode || "single", options.profile);

  if (!started) {
    captureKeyHandlers();
    install();
    started = true;
  }
  // The reader reads its settings once at import and again when the store
  // publishes a change; a mode set after that import has to be announced before
  // the lightbox is drawn, or the first screen is drawn with the old ones.
  emit();

  answers.imageListPages = options.imageListPages ?? null;
  if (options.standalone) {
    const standalone = options.standalone;
    publishImageListProps({
      filter: {
        ...(standalone.filter as Record<string, unknown>),
        currentPage: standalone.currentPage,
        itemsPerPage: standalone.itemsPerPage,
      },
      images: standalone.images,
      totalCount: standalone.totalCount,
      onChangePage: standalone.onChangePage,
    });
    if (standalone.effectiveFilter) {
      wrapImageListFilterHook(() => standalone.effectiveFilter)(
        standalone.filter
      );
    }
  }

  if (options.card) {
    const wall = options.card.kind === "wall";
    const card = document.createElement("div");
    card.className = wall ? "GalleryWallCard" : "gallery-card";
    card.innerHTML = wall
      ? `<img class="GalleryWallCard-img" /><a href="/galleries/${galleryId}"></a>`
      : `<a href="/galleries/${galleryId}"><div class="preview-button"><button></button></div><div class="preview-scrubber"></div></a>`;
    card.querySelector("a")?.addEventListener("click", (event) => {
      event.preventDefault();
    });
    document.body.appendChild(card);
    if (options.card.key) {
      card.dispatchEvent(
        new KeyboardEvent("keypress", {
          key: options.card.key,
          bubbles: true,
          cancelable: true,
        })
      );
    } else if (options.card.click) {
      card
        .querySelector(options.card.click)
        ?.dispatchEvent(
          new MouseEvent("click", { bubbles: true, cancelable: true })
        );
    }
  }

  reader.openingCanonical = options.canonicalOpening
    ? { galleryId, imageId: String(ids[at - 1] ?? "") }
    : null;

  const box = buildLightbox(
    options.carousel?.current ?? at,
    options.carousel?.total ?? options.carousel?.ids.length ?? total,
    options.carousel?.ids ?? ids,
    options.fragments
  );
  if (options.counterText !== undefined)
    box.counter.textContent = options.counterText;
  // The observer only sees what happens after it is watching. Two nudges, with a
  // pass between them: the first draws with whatever settings the reader had, the
  // second is what re-cuts the screens if the mode was changed after its import.
  document.body.appendChild(document.createElement("span"));
  await settle();
  document.body.appendChild(document.createElement("span"));
  await settle();

  return { box, container: container(), drawn: drawn() };
}

/**
 * The reader's own key handler, captured as it is registered.
 *
 * jsdom events are untrusted and `isTrusted` is an unforgeable own property,
 * while the reader deliberately ignores untrusted presses as ones the plugin
 * did not make. Calling the captured handler with a same-shaped fake event
 * reaches the guard, which still decides.
 */
const keyHandlers: ((event: unknown) => void)[] = [];
let captured = false;

function captureKeyHandlers(): void {
  if (captured) return;
  captured = true;
  const original = window.addEventListener.bind(window);
  window.addEventListener = ((
    type: string,
    handler: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions
  ) => {
    if (type === "keydown") keyHandlers.push(handler as (e: unknown) => void);
    return original(type, handler, options);
  }) as typeof window.addEventListener;
}

/** The shape a key handler reads off an event */
interface FakeKeyEvent {
  key: string;
  isTrusted: boolean;
  repeat: boolean;
  target: EventTarget | null;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
  cancelBubble: boolean;
  preventDefault(): void;
  stopPropagation(): void;
}

/**
 * A key press the reader will take.
 *
 * Runs the reader's captured handlers with a trusted event of the same shape.
 */
export function press(
  key: string,
  trusted = true,
  target: EventTarget = document.body,
  modifiers: {
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
    repeat?: boolean;
  } = {}
): FakeKeyEvent {
  const fake: FakeKeyEvent = {
    key,
    isTrusted: trusted,
    repeat: modifiers.repeat ?? false,
    target,
    ctrlKey: modifiers.ctrlKey ?? false,
    metaKey: modifiers.metaKey ?? false,
    altKey: modifiers.altKey ?? false,
    defaultPrevented: false,
    cancelBubble: false,
    preventDefault() {
      fake.defaultPrevented = true;
    },
    stopPropagation() {
      fake.cancelBubble = true;
    },
  };

  for (const handler of keyHandlers) handler(fake);
  return fake;
}

/**
 * A key event delivered the way a browser delivers one — to everyone.
 *
 * jsdom marks it untrusted, so the reader's guard leaves it alone; what it is for
 * is the other listeners on the page, which is the case a press this plugin did
 * not make models.
 */
export function dispatchKey(key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(event);
  return event;
}

/** One click on Stash's forward chevron, as a reader turns the page */
export function turn(box: LightboxBox, screens = 1): void {
  const forward = turnsLeft(readSettings()) ? box.navLeft : box.navRight;
  for (let i = 0; i < screens; i++) forward.click();
}

interface ImageState {
  held: boolean;
  resolvers: (() => void)[];
}

const imageState = (globalThis as { __mangaTestImages?: ImageState })
  .__mangaTestImages as ImageState;

/**
 * Holds every image a screen waits for, so a screen cannot go up until released.
 *
 * The reader puts a screen up when its images report themselves complete and
 * decodable; a page whose images are still arriving is the case that waits. This
 * is that case, from the DOM's side.
 */
export function holdImages(): void {
  imageState.held = true;
}

/** Releases what `holdImages` held, and lets the waiting screens go up */
export function releaseImages(): void {
  imageState.held = false;
  for (const resolve of imageState.resolvers.splice(0)) resolve();
}

/** Holds reader gallery answers until the returned release runs */
export function holdGallery(): () => void {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  answers.holdReaderGallery = pending;
  return () => {
    release();
    if (answers.holdReaderGallery === pending) answers.holdReaderGallery = null;
  };
}

/**
 * A click on a page, where in it the browser would say the pointer landed.
 *
 * jsdom lays nothing out: `offsetWidth` is 0 on every element and `offsetX` is
 * not derived from anything. The reader compares the two, so both are written
 * onto the objects for this one click — which is what a laid-out page gives it.
 */
export function clickPage(
  image: HTMLElement,
  offsetX: number,
  width = 100
): MouseEvent {
  Object.defineProperty(image, "offsetWidth", {
    value: width,
    configurable: true,
  });
  const event = new MouseEvent("click", {
    bubbles: true,
    cancelable: true,
    clientX: offsetX,
  });
  Object.defineProperty(event, "offsetX", {
    value: offsetX,
    configurable: true,
  });
  image.dispatchEvent(event);
  return event;
}

/**
 * Lays an element out for one measurement.
 *
 * jsdom measures nothing: every rect is zero, so a drag has no length to be a
 * fraction of. The reader asks the track where it is and how wide, which is all
 * this answers.
 */
export function layOut(
  element: Element,
  rect: { left: number; top: number; width: number; height: number }
): void {
  Object.defineProperty(element, "getBoundingClientRect", {
    configurable: true,
    value: () => rectObject(rect),
  });
}

/** Lays out the first page image, for tap hit tests */
export function layOutPage(
  container: Element,
  rect: { left: number; top: number; width: number; height: number }
): void {
  const image = container.querySelector(
    ".manga-reader-page img"
  ) as HTMLElement | null;
  if (image) layOut(image, rect);
}

/**
 * Gives every page box a layout width and left offset, for the progress bar's
 * width measurement.
 *
 * jsdom lays nothing out, so `offsetWidth` and `offsetLeft` stay 0. The boxes
 * are placed side by side with the given gap.
 */
export function layOutPageBoxes(
  container: Element | null,
  width: number,
  gap = 0
): HTMLElement[] {
  const pages = Array.from(
    container?.querySelectorAll<HTMLElement>(".manga-reader-page") ?? []
  );
  for (const [index, page] of pages.entries()) {
    Object.defineProperties(page, {
      offsetWidth: { configurable: true, value: width },
      offsetLeft: { configurable: true, value: index * (width + gap) },
    });
  }
  return pages;
}

export interface FlipBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayOutFlipOptions {
  width?: number;
  height?: number;
  scale?: number;
  left?: number;
  top?: number;
  boxFor?: (page: HTMLElement, index: number) => FlipBox | undefined;
}

function rectObject(rect: {
  left: number;
  top: number;
  width: number;
  height: number;
}) {
  return {
    ...rect,
    x: rect.left,
    y: rect.top,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    toJSON: () => rect,
  };
}

/**
 * Lays out the container and its page elements for the page-curl measurement.
 *
 * jsdom has no layout: this gives the container a layout box, its pages the
 * measured boxes, and the container's `offsetWidth`/`offsetHeight` the same
 * untransformed size the browser would report. Returns a restore function.
 */
export function layOutFlip(
  container: HTMLElement,
  boxes: FlipBox[],
  options: LayOutFlipOptions = {}
): () => void {
  const width = options.width ?? 1440;
  const height = options.height ?? 763;
  const scale = options.scale ?? 1;
  const left = options.left ?? 0;
  const top = options.top ?? 0;
  const containerRect = {
    left,
    top,
    width: width * scale,
    height: height * scale,
  };
  const ownKeys = [
    "getBoundingClientRect",
    "offsetWidth",
    "offsetHeight",
  ] as const;
  const previousOwn = ownKeys.map(
    (key) => [key, Object.getOwnPropertyDescriptor(container, key)] as const
  );
  const previousProto = Object.getOwnPropertyDescriptor(
    Element.prototype,
    "getBoundingClientRect"
  );
  const originalRect = Element.prototype.getBoundingClientRect;

  Object.defineProperty(container, "getBoundingClientRect", {
    configurable: true,
    value: () => rectObject(containerRect),
  });
  Object.defineProperty(container, "offsetWidth", {
    configurable: true,
    value: width,
  });
  Object.defineProperty(container, "offsetHeight", {
    configurable: true,
    value: height,
  });
  Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
    if (
      this instanceof HTMLElement &&
      this.classList.contains("manga-reader-page") &&
      container.contains(this)
    ) {
      const pages = Array.from(
        container.querySelectorAll(".manga-reader-page")
      );
      const index = pages.indexOf(this);
      const box =
        options.boxFor?.(this, index) ??
        boxes[index % Math.max(1, boxes.length)] ??
        boxes[0];
      if (box) {
        return rectObject({
          left: containerRect.left + box.x * scale,
          top: containerRect.top + box.y * scale,
          width: box.w * scale,
          height: box.h * scale,
        }) as DOMRect;
      }
    }
    return originalRect.call(this);
  };
  return () => {
    if (previousProto) {
      Object.defineProperty(
        Element.prototype,
        "getBoundingClientRect",
        previousProto
      );
    } else {
      delete (Element.prototype as unknown as Record<string, unknown>)
        .getBoundingClientRect;
    }
    for (const [key, descriptor] of previousOwn) {
      if (descriptor) {
        Object.defineProperty(container, key, descriptor);
      } else {
        delete (container as unknown as Record<string, unknown>)[key];
      }
    }
  };
}

/**
 * A pointer event as a finger sends one.
 *
 * jsdom's `PointerEvent` is not everywhere, and the properties the reader reads
 * (which pointer, and whether it is a touch) are the ones it needs; they are
 * written onto a MouseEvent so the event still travels like one.
 */
function fakeGl(
  canvas: HTMLCanvasElement,
  isLost: () => boolean = () => false,
  compileOk = true
): unknown {
  const base: Record<string, unknown> = {
    canvas: { width: canvas.width || 1, height: canvas.height || 1 },
    isContextLost: isLost,
    getShaderParameter: () => compileOk,
    getProgramParameter: () => true,
    getAttribLocation: () => 0,
    getUniformLocation: () => ({}),
    createShader: () => ({}),
    createProgram: () => ({}),
    createTexture: () => ({}),
    createBuffer: () => ({}),
    getExtension: () => null,
  };
  return new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      if (typeof prop === "string" && prop === prop.toUpperCase()) return 1;
      return () => undefined;
    },
  });
}

function fake2d(canvas: HTMLCanvasElement): unknown {
  return new Proxy({ canvas, filter: "none" } as Record<string, unknown>, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      if (prop === "createLinearGradient") {
        return () => ({ addColorStop: () => undefined });
      }
      return () => undefined;
    },
  });
}

/** Stubs both canvas contexts and returns the offscreen 2D canvases created. */
export function stubCanvasContexts(
  isLost: () => boolean = () => false,
  compileOk = true
): Set<HTMLCanvasElement> {
  vi.stubGlobal("CanvasRenderingContext2D", class {});
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(
    1000
  );
  vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(
    1500
  );
  const offscreen = new Set<HTMLCanvasElement>();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement, type: string) {
      if (type === "webgl") return fakeGl(this, isLost, compileOk);
      offscreen.add(this);
      return fake2d(this);
    } as unknown as HTMLCanvasElement["getContext"]
  );
  return offscreen;
}

export function pointer(
  type: string,
  options: { id?: number; x: number; y: number; touch?: boolean }
): MouseEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: options.x,
    clientY: options.y,
  });
  Object.defineProperty(event, "pointerId", {
    value: options.id ?? 1,
    configurable: true,
  });
  Object.defineProperty(event, "pointerType", {
    value: options.touch === false ? "mouse" : "touch",
    configurable: true,
  });
  return event;
}
