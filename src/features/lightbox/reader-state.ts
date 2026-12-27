/**
 * Mutable reader state shared by the reader modules and the Chapters tab.
 *
 * @packageDocumentation
 */
import type { MangaReaderTouchPoint } from "./input/touch";
import type { MangaReaderPage } from "./layout/spreads";
import { fitView } from "./layout/zoom";
import type { MangaReaderView } from "./layout/zoom";
import type { MangaReaderGallery } from "./types";
import type {
  StashImageListIdentity,
  StashImageListSnapshot,
} from "./stash/image-list";
import { pageAt } from "./paged";

/** A paged Stash ImageList that follows the reader across its page boundaries. */
export interface MangaReaderListSync {
  /** The reader's gallery id for this lightbox */
  galleryId: string;
  /** Identity of the list being followed */
  origin: StashImageListIdentity;
  /** The page last requested from Stash, or null when none is pending */
  pendingPage: number | null;
}

/** Pointer press position and timestamp for reader gestures. */
export interface MangaReaderPress {
  /** Horizontal position of the press, in viewport pixels. */
  x: number;
  /** Vertical position of the press, in viewport pixels. */
  y: number;
  /** Time of the press, on the event clock. */
  at: number;
}

/** Mutable reader state shared by the reader modules and the Chapters tab. */
export const reader = {
  /** The lightbox being worked in */
  root: null as Element | null,
  /** This plugin's container inside the lightbox */
  container: null as HTMLElement | null,
  /**
   * Where the pages are drawn: fitted, moved, and at what scale. Reset when the
   * lightbox closes, because the next gallery is not this one.
   */
  view: fitView() as MangaReaderView,
  /**
   * The untransformed picture area's size, cached for pan bounds so a drag does not
   * read layout on every pointer move. Cleared on resize and deactivate.
   */
  panBox: null as {
    /** Picture area width, in pixels */
    width: number;
    /** Picture area height, in pixels */
    height: number;
  } | null,
  /**
   * The galleries whose pages are in hand, by id. Bounded; a session convenience,
   * not a store.
   */
  loaded: new Map<string, MangaReaderGallery>(),
  /** The gallery being read */
  galleryId: null as string | null,
  /**
   * The gallery a lightbox belongs to, when the path could not say — see galleryOf.
   * Held for the lifetime of one lightbox; `wanted()` and `step()` read it often.
   */
  pageGalleryId: null as string | null,
  /**
   * The gallery the last card activation was inside, and whether it was the
   * card's preview button, or null. Read from the activated element's ancestors
   * rather than URL-matching, since lazy-loaded thumbnails may have swapped `src`.
   * Spent by `galleryOf`; keeps the takeover synchronous on pages the path cannot
   * answer.
   */
  activatedCard: null as {
    /** The id of the gallery the card links to. */
    id: string;
    /** Whether the activation landed on the card's preview button. */
    preview: boolean;
  } | null,
  /**
   * Which answer about a lightbox's gallery was in force — see galleryOf. The order
   * depends on where the lightbox was opened from, so this keeps that source with
   * the id for loadGallery.
   */
  gallerySource: null as "path" | "card" | "image" | "images" | null,
  /** Snapshot of the standalone ImageList lightbox being opened */
  imageSourceSnapshot: null as StashImageListSnapshot | null,
  /**
   * The paged Stash list whose page follows the reader, once the lightbox was
   * confirmed to have opened from it. Null when the list does not follow.
   */
  listSync: null as MangaReaderListSync | null,
  /**
   * Set by the bridge when openReader hands over a canonical path-ordered list
   * (Chapters tab), with the image the request starts on. Consumed by loadGallery;
   * ignored unless the lightbox opens on that gallery and image.
   */
  openingCanonical: null as {
    /** The id of the canonical gallery whose list was handed over. */
    galleryId: string;
    /** The id of the image the request starts on. */
    imageId: string;
  } | null,
  /**
   * Every image whose galleries are being asked about, and the callers waiting on
   * the answer. Cleared when it arrives; answers are kept in galleriesOfImage.
   */
  imageWaiters: {} as {
    /**
     * Callers waiting for this image's gallery answer.
     *
     * @returns The waiters registered for the image
     */
    [imageId: string]: (() => void)[];
  },
  /**
   * Every image whose galleries have been asked about, and the gallery ids the
   * server named. Kept across lightboxes so a second visit is synchronous, in a
   * bounded LRU Map — see askAboutImage. Whether one is marked is checked against
   * the current store.
   */
  galleriesOfImage: new Map<string, string[]>(),
  /**
   * Whether this lightbox has not shown a first screen or column yet. Its first
   * display appears without an arrival animation; cleared when that display runs.
   */
  opening: false,
  /** The screen the reader has asked for */
  shownAt: -1,
  /**
   * Which draw the screen on the way in belongs to; an older reveal must not land
   * on top of a newer one — see draw.
   */
  drawGeneration: 0,
  /**
   * The screen whose images are still on their way, or -1 for none. `shownAt` is
   * what was asked for; this is what is still being waited on. Kept separate so a
   * DOM change during the wait cannot redraw the screen and reset the wait.
   */
  awaiting: -1,
  /**
   * Whether the current screen's arrival animation is still running. Auto-play
   * waits for it to finish before starting the next countdown.
   */
  animating: false,
  /** How many times the reader's container was reinserted after removal. */
  reinserts: 0,
  /** This lightbox was given up on after repeated container removals */
  abandoned: false,
  /** Whether the session's first gallery read has been logged. */
  logged: false,
  /** The lightbox whose clicks and wheel events this plugin is listening to, if any. See watchLightboxInput. */
  inputRoot: null as Element | null,
  /**
   * The gallery whose pages are on their way, and the lightbox that asked. One
   * fetch per opening; both id and element must match for an answer to count.
   */
  pending: null as {
    /** The id of the gallery being fetched. */
    id: string;
    /** The lightbox that asked for the fetch. */
    lightbox: Element;
  } | null,
  /** A gallery whose read failed for the current lightbox; not retried until it closes */
  failedGallery: null as string | null,
  /**
   * Galleries whose image count is being asked for. One question per gallery at a
   * time, since passes over the document are frequent.
   */
  counting: new Set<string>(),
  /** Which re-read of a gallery's pages the answer belongs to. See refresh. */
  refreshing: 0,
  /**
   * The lightbox the chapters were last handed to, the gallery, and the image
   * list; prevents handing unchanged lists twice and re-hands updated ones.
   */
  handedFor: null as {
    /** The lightbox the list was handed to. */
    lightbox: Element;
    /** The id of the gallery the list belongs to. */
    gallery: string;
    /** The image list that was handed over. */
    images: MangaReaderGallery["images"];
  } | null,
  /**
   * Where the reader is, in the pages of the gallery it is reading. -1 until the
   * gallery is read and the lightbox says which image it is showing. A turn is
   * arithmetic on this, not a keystroke aimed at Stash's index.
   */
  place: -1,
  /**
   * Where the click asked the reader to open, or -1 for none. A card's preview
   * button asks for page 0 of the reader's own list; spent by ensurePlace.
   */
  startPlace: -1,
  /**
   * The gallery the column was built for, or null when no column is up. Rebuilt
   * only when the gallery or pages change; rebuilding would throw away the scroll
   * position, which in this mode *is* where the reader is.
   */
  columnFor: null as string | null,
  /**
   * The container the column was built into. Compared as an element so a stale
   * container cannot be mistaken for the current one.
   */
  columnIn: null as Element | null,
  /** The page list the column was built from, so a revalidated one rebuilds it */
  columnPagesOf: null as MangaReaderPage[] | null,
  /**
   * A page the column is to be scrolled to, or null when nothing has asked. Written
   * only by things that move the reader, never by the reader's own scrolling.
   */
  scrollTo: null as number | null,
  /**
   * Page a windowed progress-bar drag is waiting to release at, or null when none.
   * Kept apart from scrollTo so passes during the drag do not consume it early.
   */
  columnSeek: null as number | null,
  /**
   * The reserve the column was last fitted with, or null before it has been fitted
   * at all — see refitIfReserveChanged.
   */
  fittedWith: null as number | null,
  /** What the wheel has travelled since the last screen it turned */
  wheelRun: 0,
  /** The timer that forgets it once the wheel has stopped */
  wheelRest: null as number | null,
  /**
   * Where a drag in the column started, and where the box was scrolled to then —
   * the drag is a scroll.
   */
  dragFrom: null as {
    /** Horizontal pointer position when the drag started, in viewport pixels. */
    x: number;
    /** Vertical pointer position when the drag started, in viewport pixels. */
    y: number;
    /** Container's horizontal scroll offset when the drag started. */
    left: number;
    /** Container's vertical scroll offset when the drag started. */
    top: number;
    /** Time of the press that started the drag. */
    at: number;
  } | null,
  /** The press currently in progress on the pages, if any. */
  pressed: null as MangaReaderPress | null,
  /**
   * Whether the press that has just ended was anything but a click. Read by the
   * click handler, which cannot tell for itself.
   */
  held: false,
  /** Active touch pointers, by pointer id. */
  touches: new Map<number, MangaReaderTouchPoint>(),
  /** The first finger of this gesture, while it is the only one */
  touchDown: null as {
    /** Horizontal position where the first finger went down, in viewport pixels. */
    x: number;
    /** Vertical position where the first finger went down, in viewport pixels. */
    y: number;
    /** Time of the first finger going down. */
    at: number;
    /** Whether a second finger joined, making the gesture a pinch. */
    multi: boolean;
  } | null,
  /** Where the last move left the finger, for a pan's deltas */
  touchPan: null as {
    /** Horizontal position of the last move. */
    x: number;
    /** Vertical position of the last move. */
    y: number;
  } | null,
  /** The pinch in hand: the zoom and view it began from, and the point it holds */
  pinch: null as {
    /** The zoom the pinch began at. */
    startZoom: number;
    /** The distance between the fingers when the pinch began. */
    startDistance: number;
    /** The point the zoom is held about, in untransformed page space. */
    anchor: {
      /** Horizontal coordinate of the anchor. */
      x: number;
      /** Vertical coordinate of the anchor. */
      y: number;
    };
    /** The view the pinch began from. */
    view: MangaReaderView;
  } | null,
  /**
   * When the last touch that answered for itself ended, on the events' own clock.
   * Tells the follow-up click apart from a mouse click; cleared as used.
   */
  touchAnsweredAt: 0,
  /**
   * The page the reader is on, as Stash's own router last reported it. Null until
   * the first report.
   */
  seenPath: null as string | null,
  /** Last page read, kept after close so the Chapters tab opens on that page */
  lastPage: null as {
    /** The id of the gallery last read. */
    galleryId: string;
    /** The id of the page last shown. */
    pageId: string;
  } | null,
};

/**
 * The page the reader is on in a gallery, by id, or null when they are not in it.
 * The Chapters tab uses it to default a new chapter to the page being read; an id
 * survives the two halves counting in different orders.
 *
 * @param galleryKey - The id of the gallery being read.
 * @returns The id of the page being read, or null when none is known
 */
export const readingPageIdNow = (galleryKey: string): string | null => {
  const gallery = reader.loaded.get(galleryKey);
  if (gallery && reader.place >= 0) {
    return pageAt(gallery, reader.place)?.id ?? null;
  }
  if (reader.lastPage?.galleryId === galleryKey) {
    return reader.lastPage.pageId;
  }
  return null;
};
