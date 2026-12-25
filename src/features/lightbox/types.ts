/**
 * The reading half's runtime types: what is being read, and where it is.
 *
 * Reader settings types live in `core/settings/reader.ts`. Stash's API is declared
 * once for the whole plugin, in `../plugin-api`: the two halves are one bundle now,
 * and a second `IPluginApi` in the same program does not compile — TypeScript
 * refuses two declarations of `window.PluginApi` with different types, which is what
 * two hand-written interfaces for one API are. What is left here is what belongs to
 * this half alone.
 *
 * This file is the types' home only; the reader's modules export the functions
 * themselves and import each other directly.
 *
 * @packageDocumentation
 */
import type { GalleryFileScope } from "@/core/gallery-files";
import type { MangaReaderPlacedChapter } from "@/features/chapters/chapters";
import type { MangaReaderPage, MangaReaderScreen } from "./layout/spreads";
import type { LightboxImage } from "./stash/stash-lightbox";

/**
 * The order the lightbox is showing its images in — see lightboxOrder in
 * stash-lightbox.ts for where it comes from and why it is not always path.
 */
export interface MangaReaderOrder {
  /** Field the lightbox is sorted by */
  sort: string;
  /** Sort direction, ascending or descending */
  direction: "ASC" | "DESC";
}

/** What a chord does once the mode and the reader's setting have both been asked */
export type MangaReaderWheelEffect =
  | "turn"
  | "zoom"
  | "pan"
  | "scroll"
  | "none";

/** One page chunk fetched for a paged list. */
export interface MangaReaderPageChunk {
  /** Pages in the chunk */
  pages: MangaReaderPage[];
  /** The same images in Stash's lightbox shape */
  images: LightboxImage[];
}

/** Lazy page loading state for a gallery or standalone image list. */
export interface MangaReaderPaging {
  /** Pages per chunk */
  chunkSize: number;
  /** Total pages in the source list */
  total: number;
  /** Whether pages/images already span the whole list and chunks fill details only */
  complete: boolean;
  /** Chunk numbers loaded */
  loaded: Set<number>;
  /** Chunk requests in flight */
  loading: Map<number, Promise<boolean>>;
  /**
   * Windowed paging only: the chunk containing the reader's current place.
   *
   * A far chunk answer replaces the loaded window only while it is still this
   * chunk, so an older request cannot move the window away from the reader.
   */
  target?: number;
  /**
   * Reads one chunk of page details from the server.
   *
   * @param chunk - Zero-based chunk number
   * @returns The chunk's pages and lightbox images
   */
  fetchChunk(chunk: number): Promise<MangaReaderPageChunk>;
}

/** What is being read: the pages, where the reader is, and where its chapters are. */
export interface MangaReaderGallery {
  /** Identity of the gallery being read */
  id: string;
  /** The gallery's pages in reading order */
  pages: MangaReaderPage[];
  /**
   * The same pages in the shape Stash's lightbox reads, kept so that the handover
   * needs nothing but the gallery: a lightbox opens again and again on a gallery
   * already read, and every one of those is a lightbox to hand the chapters to.
   */
  images: LightboxImage[];
  /**
   * The order these pages were read in.
   *
   * Kept because a re-read has to be in the same one: `refresh` corrects membership,
   * and a list asked for again in whatever the address bar says at that moment would
   * be another order drawn under a reader who is halfway through this one. Also the
   * record of a read that fell back to path because the URL named another list.
   */
  order: MangaReaderOrder;
  /** The order the address bar or opening source asked for before any fallback */
  requestedOrder: MangaReaderOrder;
  /** Whether these pages are the gallery's full canonical path-ordered list. */
  canonical: boolean;
  /** Whether physical pages were in effect when these pages were read */
  physicalMode: boolean;
  /**
   * Identity of the filtered list these pages came from, when the gallery was
   * opened through a filtered Images tab. Absent for a full-gallery read.
   */
  filterKey?: string;
  /** The pages grouped into screens by the pairing rules */
  screens: MangaReaderScreen[];
  /**
   * What those screens were laid out from.
   *
   * The screens are a function of the settings, so a cached gallery is only good for
   * the settings it was laid out under. Without this, a gallery read once and opened
   * again after a switch was moved would be drawn the old way — the cache outliving
   * the settings it was built from.
   *
   * The three layout settings as one string, rather than a flag per setting: the
   * pass asks whether these pages were cut by what is set now, and a fourth layout
   * setting then changes the answer without anyone remembering to add it here. See
   * pairingKey in reader-gallery.ts.
   */
  pairedWith: string;
  /**
   * Whether chunk loading changed the loaded pages so the screens need re-cutting
   * without treating the layout settings as changed.
   */
  rescreens?: boolean;
  /**
   * The gallery's chapters, placed in the order the pages came back in.
   *
   * Placed when the gallery is read, and replaced when the chapter list changes.
   * See placeChapters and watchChapters.
   */
  chapters: MangaReaderPlacedChapter[];
  /**
   * The physical scope this gallery's pages were read from, and how many files the
   * server counted — present only when the pages are file occurrences.
   *
   * Kept so a cached gallery can be revalidated with the right question: a file
   * count, where the deduped mode asks `image_count`. See revalidate in reader-gallery.ts.
   */
  fileScope?: GalleryFileScope;
  /** How many files the server counted, present with fileScope */
  fileTotal?: number;
  /** Global page index of `pages[0]`; absent means zero */
  base?: number;
  /** Chunk loading state, when the pages load lazily */
  paging?: MangaReaderPaging;
}
