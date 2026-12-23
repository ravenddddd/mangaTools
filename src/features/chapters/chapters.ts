/**
 * Where a gallery's chapters are, in the order it is being read.
 *
 * Pure data and pure functions: no PluginAPI, no DOM. Each chapter is a name and
 * a set of canonical page ids under `plugin.mangaTools.chapters`, because
 * Stash's `image_index` counts path order and breaks under any other sort.
 *
 * Membership is stored; display order is not. The reader places a chapter at its
 * earliest page on screen. A page in no chapter is normal. A gallery without a
 * stored field falls back to Stash's integer runs (see chaptersFromStash);
 * reading writes nothing.
 *
 * @packageDocumentation
 */
import type { MangaReaderPage } from "@/features/lightbox/layout/spreads";

/** A chapter as this plugin stores it: a name and the ids of its pages. */
export interface MangaReaderChapter {
  /** May be empty; Stash allows an unnamed chapter. */
  title: string;
  /**
   * Canonical page ids: file occurrence ids when the gallery has a physical file
   * list, image ids otherwise. A set, not a sequence. The stored field calls this
   * key `files`.
   */
  pages: string[];
}

/** A chapter placed in the order currently on screen. */
export interface MangaReaderPlacedChapter extends MangaReaderChapter {
  /** Index of its earliest page on screen */
  at: number;
  /** Index of its latest page, measured from its own pages */
  to: number;
}

/**
 * Stored shape version. This build writes only the new v1 shape, whose rows
 * carry both `files` (canonical page ids) and derived `images`.
 */
export const CHAPTERS_VERSION = 1;

/** Old file-identity version; read only, never written, for pre-release data. */
const LEGACY_FILES_VERSION = 2;

/** What a chapters field holds, once it has been read. */
interface StoredChapters {
  v?: unknown;
  chapters?: unknown;
}

/** A stored chapter row, as far as either version's keys go. */
interface StoredChapterRow {
  title?: unknown;
  images?: unknown;
  files?: unknown;
}

/**
 * A stored chapters field as the current canonical pages read it, or null when
 * unreadable. Entries are kept as far as they can be read. New rows read
 * `files`; legacy image-only rows read `images` and are converted to the first
 * occurrence when the pages are file occurrences.
 *
 * @param raw - Stored chapters field JSON, or null when unset
 * @param pages - Gallery pages in reading order
 * @param physical - Whether pages are file occurrences rather than image ids
 * @returns The stored chapters, or null when the field is unset or unreadable
 */
export function readChapters(
  raw: string | null,
  pages: MangaReaderPage[],
  physical: boolean
): MangaReaderChapter[] | null {
  if (!raw) return null;

  let stored: StoredChapters | null = null;
  try {
    stored = JSON.parse(raw) as StoredChapters;
  } catch {
    // Edited by hand, or another plugin's value under our key. Either way it is
    // not a list of chapters, and Stash's own is the honest fallback.
    return null;
  }

  if (!stored || typeof stored !== "object") return null;
  if (stored.v !== CHAPTERS_VERSION && stored.v !== LEGACY_FILES_VERSION) {
    return null;
  }
  if (!Array.isArray(stored.chapters)) return null;

  let fileIds: Map<string, string> | null = null;
  const chapters: MangaReaderChapter[] = [];

  for (const entry of stored.chapters) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as StoredChapterRow;

    const hasFiles = Array.isArray(row.files);
    const source = hasFiles ? row.files : row.images;
    if (!Array.isArray(source)) continue;

    let ids = stringIds(source);
    if (!hasFiles && physical) {
      fileIds ??= fileIdsByImage(pages);
      ids = firstOccurrences(ids, fileIds);
    }

    chapters.push({
      title: typeof row.title === "string" ? row.title : "",
      pages: ids,
    });
  }

  return chapters;
}

function stringIds(source: unknown[]): string[] {
  const ids: string[] = [];
  for (const id of source) {
    if (typeof id === "string" || typeof id === "number") ids.push(String(id));
  }
  return ids;
}

/**
 * The deduplicated image a page shows: its imageId, or the page id without one.
 *
 * @param page - Reader page to resolve
 * @returns The page's image id, or its page id when it has none
 */
export function pageImageId(page: MangaReaderPage): string {
  return page.imageId || page.id;
}

function fileIdsByImage(pages: MangaReaderPage[]): Map<string, string> {
  const first = new Map<string, string>();
  for (const page of pages) {
    const imageId = pageImageId(page);
    if (!first.has(imageId)) first.set(imageId, page.id);
  }
  return first;
}

function firstOccurrences(
  imageIds: string[],
  first: Map<string, string>
): string[] {
  const ids: string[] = [];
  for (const imageId of imageIds) {
    const fileId = first.get(imageId);
    if (fileId !== undefined) ids.push(fileId);
  }
  return ids;
}

/**
 * Image-id chapters as file-id chapters: each image becomes its first occurrence
 * in the page list. Unmatched ids are dropped from the membership, not the chapter.
 *
 * @param chapters - Chapters whose pages hold image ids
 * @param pages - Gallery pages in reading order
 * @returns The chapters with each page replaced by its first file occurrence
 */
export function toFileChapters(
  chapters: MangaReaderChapter[],
  pages: MangaReaderPage[]
): MangaReaderChapter[] {
  const first = fileIdsByImage(pages);

  return chapters.map((chapter) => ({
    title: chapter.title,
    pages: firstOccurrences(chapter.pages, first),
  }));
}

/**
 * A chapter list as the field's own JSON string, the inverse of readChapters. Keys
 * are written in a fixed order so the same chapters always produce the same bytes.
 *
 * @param chapters - Chapters to serialize
 * @param pages - Gallery pages resolving page ids to image ids
 * @returns The stored chapters field JSON string
 */
export function serializeChapters(
  chapters: MangaReaderChapter[],
  pages: MangaReaderPage[]
): string {
  const imageOf = new Map<string, string>();
  for (const page of pages) imageOf.set(page.id, pageImageId(page));

  return JSON.stringify({
    v: CHAPTERS_VERSION,
    chapters: chapters.map((chapter) => {
      const files = chapter.pages.map((id) => String(id));
      // `files` is the precise membership; `images` is the deduplicated view
      // derived from it at write time. A page id the current page list cannot
      // resolve contributes no image.
      const images = [
        ...new Set(
          files
            .map((id) => imageOf.get(id))
            .filter((imageId): imageId is string => imageId !== undefined)
        ),
      ];

      return {
        title: typeof chapter.title === "string" ? chapter.title : "",
        files,
        images,
      };
    }),
  });
}

/**
 * Stash's chapter rows translated to runs of path-ordered image ids. Each row runs
 * from its start to the next start (or the end); rows whose start falls outside
 * `pathIds` are dropped. Pure translation; writes nothing.
 *
 * @param rows - Stash chapter rows with an optional title and one-based image_index
 * @param pathIds - Path-ordered image ids of the gallery
 * @returns The chapters as runs of path-ordered image ids
 */
export function chaptersFromStash(
  rows: { title?: unknown; image_index?: unknown }[] | null | undefined,
  pathIds: string[]
): MangaReaderChapter[] {
  if (!Array.isArray(rows)) return [];

  // By start, because the runs are read off consecutive pairs — and Stash's own
  // order is not something to rely on for that. If two rows share a start, the
  // first one wins.
  const starts: { title: string; index: number }[] = [];
  const seen = new Set<number>();
  for (const row of rows) {
    const index = Number(row?.image_index);
    if (!Number.isInteger(index) || index < 1 || index > pathIds.length)
      continue;
    if (seen.has(index)) continue;
    seen.add(index);

    starts.push({
      title: typeof row?.title === "string" ? row.title : "",
      index,
    });
  }

  starts.sort((a, b) => a.index - b.index);

  return starts.map((start, i) => {
    const next = starts[i + 1];
    const end = next ? next.index - 1 : pathIds.length;

    return {
      title: start.title,
      pages: pathIds.slice(start.index - 1, end),
    };
  });
}

/** Chapters that can be placed, with their positions in the current order. */
export interface PlacedChapterList {
  /** The placed chapters in their input order. */
  baseChapters: MangaReaderChapter[];
  /** The placed chapters sorted by earliest page, with their positions. */
  chapters: MangaReaderPlacedChapter[];
}

/**
 * Places each chapter at its earliest page in this order and records its latest
 * page. Chapters with no page on screen are dropped from both lists; ties keep
 * input order.
 *
 * @param chapters - Chapters to place
 * @param pages - Gallery pages in current order
 * @returns The placeable chapters in input order and sorted by earliest page
 */
export function placeChapterList(
  chapters: MangaReaderChapter[],
  pages: MangaReaderPage[]
): PlacedChapterList {
  const position = new Map<string, number>();
  for (let i = 0; i < pages.length; i++) {
    if (!position.has(pages[i].id)) position.set(pages[i].id, i);
  }

  const baseChapters: MangaReaderChapter[] = [];
  const placed: MangaReaderPlacedChapter[] = [];
  for (const chapter of chapters) {
    let at = -1;
    let to = -1;
    for (const id of chapter.pages) {
      const index = position.get(id);
      if (index === undefined) continue;
      if (at < 0 || index < at) at = index;
      if (index > to) to = index;
    }

    if (at < 0) continue;
    baseChapters.push(chapter);
    placed.push({ title: chapter.title, pages: chapter.pages, at, to });
  }

  placed.sort((a, b) => a.at - b.at);
  return { baseChapters, chapters: placed };
}

/**
 * Placed chapters only, dropping those the order cannot anchor.
 *
 * @param chapters - Chapters to place
 * @param pages - Gallery pages in current order
 * @returns The placeable chapters sorted by earliest page
 */
export function placeChapters(
  chapters: MangaReaderChapter[],
  pages: MangaReaderPage[]
): MangaReaderPlacedChapter[] {
  return placeChapterList(chapters, pages).chapters;
}

/** Page id to position; unknown ids sort last rather than being dropped. */
function positionsIn(order: string[]): (id: string) => number {
  const position = new Map<string, number>();
  for (let i = 0; i < order.length; i++) {
    if (!position.has(order[i])) position.set(order[i], i);
  }

  return (id) => position.get(id) ?? Number.MAX_SAFE_INTEGER;
}

/**
 * Whether any chapter begins at this page in the given order.
 *
 * @param chapters - Chapters to test
 * @param order - Page ids in screen order
 * @param pageId - Page to test
 * @returns Whether a chapter starts at the page
 */
export function chapterStartsAt(
  chapters: MangaReaderChapter[],
  order: string[],
  pageId: string
): boolean {
  const position = positionsIn(order);
  const at = position(pageId);
  if (at === Number.MAX_SAFE_INTEGER) return false;
  return chapters.some((chapter) => startOf(chapter, position) === at);
}

/** Where a chapter begins in an order: the position of its earliest page */
function startOf(
  chapter: MangaReaderChapter,
  position: (id: string) => number
): number {
  let at = Number.MAX_SAFE_INTEGER;
  for (const id of chapter.pages) {
    const index = position(id);
    if (index < at) at = index;
  }

  return at;
}

/**
 * Sorts each chapter's pages into `order` and the chapters by where they begin.
 * Pages absent from `order` stay at the end of their chapter in written order;
 * tied chapters keep written order; nothing is dropped or merged.
 */
function inOrder(
  chapters: MangaReaderChapter[],
  position: (id: string) => number
): MangaReaderChapter[] {
  return chapters
    .map((chapter, index) => ({
      chapter: {
        title: chapter.title,
        pages: [...chapter.pages].sort((a, b) => position(a) - position(b)),
      },
      at: startOf(chapter, position),
      index,
    }))
    .sort((a, b) => (a.at === b.at ? a.index - b.index : a.at - b.at))
    .map((entry) => entry.chapter);
}

/**
 * Adds a chapter at this page, taking the run up to the next chapter's start or
 * the end of the gallery. Null when the page is unknown or a chapter already
 * begins there.
 *
 * @param chapters - Existing chapters
 * @param order - Page ids in reading order
 * @param pageId - Page where the new chapter starts
 * @param title - Title of the new chapter
 * @returns The updated chapters, or null when the page is unknown or already starts a chapter
 */
export function addChapterAt(
  chapters: MangaReaderChapter[],
  order: string[],
  pageId: string,
  title: string
): MangaReaderChapter[] | null {
  const position = positionsIn(order);
  const at = position(pageId);
  if (at === Number.MAX_SAFE_INTEGER) return null;

  const starts = chapters.map((chapter) => startOf(chapter, position));
  if (starts.some((start) => start === at)) return null;

  // Where it ends: the next chapter's start, or the end of the gallery. A chapter
  // the order cannot place is not a boundary — it has no position to be one at.
  const next = starts.filter(
    (start) => start > at && start !== Number.MAX_SAFE_INTEGER
  );
  const end = next.length > 0 ? Math.min(...next) : order.length;

  const rest = chapters.map((chapter) => ({
    title: chapter.title,
    pages: chapter.pages.filter((id) => {
      const index = position(id);
      return index < at || index >= end;
    }),
  }));

  return inOrder([...rest, { title, pages: order.slice(at, end) }], position);
}

/**
 * Renames the chapter beginning at this page without changing its pages.
 *
 * @param chapters - Existing chapters
 * @param order - Page ids in reading order
 * @param startPageId - Page where the chapter currently starts
 * @param title - New chapter title
 * @returns The updated chapters, or null when no chapter starts at the page
 */
export function renameChapterAt(
  chapters: MangaReaderChapter[],
  order: string[],
  startPageId: string,
  title: string
): MangaReaderChapter[] | null {
  const position = positionsIn(order);
  const at = position(startPageId);
  if (at === Number.MAX_SAFE_INTEGER) return null;

  const found = chapters.findIndex(
    (chapter) => startOf(chapter, position) === at
  );
  if (found < 0) return null;

  return chapters.map((chapter, index) =>
    index === found ? { title, pages: chapter.pages } : chapter
  );
}

interface RecutEntry {
  chapter: MangaReaderChapter;
  at: number;
  title?: string;
}

/**
 * Cuts placed entries into contiguous runs between their starts, keeping each
 * chapter's pages outside the order at its end.
 *
 * @param entries - Chapters with their final starts
 * @param order - Page ids in reading order
 * @param position - Maps a page id to its position in `order`
 * @returns The re-cut chapters sorted by start
 */
function recutPlaced(
  entries: RecutEntry[],
  order: string[],
  position: (id: string) => number
): MangaReaderChapter[] {
  const sorted = entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) =>
      a.entry.at === b.entry.at ? a.index - b.index : a.entry.at - b.entry.at
    );
  return sorted.map(({ entry }, index) => ({
    title: entry.title ?? entry.chapter.title,
    pages: [
      ...order.slice(
        entry.at,
        index + 1 < sorted.length ? sorted[index + 1].entry.at : order.length
      ),
      ...entry.chapter.pages.filter(
        (id) => position(id) === Number.MAX_SAFE_INTEGER
      ),
    ],
  }));
}

/**
 * Moves the chapter starting at `fromPageId` to start at `toPageId`, re-cutting
 * chapters into runs between their starts. Null if either page is unknown, the
 * chapter does not start at `fromPageId`, another chapter starts at `toPageId`, or
 * the destination is its current start. Re-cutting absorbs an unowned gap into the
 * preceding chapter, unlike a plain removal.
 *
 * @param chapters - Existing chapters
 * @param order - Page ids in reading order
 * @param fromPageId - Page where the chapter currently starts
 * @param toPageId - Page where the chapter should start
 * @returns The re-cut chapters, or null when the move is invalid
 */
export function moveChapterStart(
  chapters: MangaReaderChapter[],
  order: string[],
  fromPageId: string,
  toPageId: string
): MangaReaderChapter[] | null {
  const position = positionsIn(order);
  const from = position(fromPageId);
  const to = position(toPageId);
  if (from === Number.MAX_SAFE_INTEGER || to === Number.MAX_SAFE_INTEGER)
    return null;
  if (from === to) return null;

  const moved = chapters.findIndex(
    (chapter) => startOf(chapter, position) === from
  );
  if (moved < 0) return null;
  // Somewhere another chapter already begins: the two would end up sharing their
  // first page, and one of them would hold nothing.
  if (chapterStartsAt(chapters, order, toPageId)) return null;

  // Everything the order can place, re-cut; then whatever it cannot, kept as it
  // was and kept last.
  const entries = chapters.map((chapter, index) => ({
    chapter,
    at: index === moved ? to : startOf(chapter, position),
  }));
  const placed = entries.filter(
    (entry) => entry.at !== Number.MAX_SAFE_INTEGER
  );
  const unplaced = entries
    .filter((entry) => entry.at === Number.MAX_SAFE_INTEGER)
    .map((entry) => entry.chapter);

  return [...recutPlaced(placed, order, position), ...unplaced];
}

/**
 * Removes the chapter beginning at this page; its pages become unowned rather than
 * joining the previous chapter. Only an exact start matches, so a stale form
 * cannot delete a different chapter.
 *
 * @param chapters - Existing chapters
 * @param order - Page ids in reading order
 * @param pageId - Page where the chapter starts
 * @returns The remaining chapters, or null when no chapter starts at the page
 */
export function removeChapterStartingAt(
  chapters: MangaReaderChapter[],
  order: string[],
  pageId: string
): MangaReaderChapter[] | null {
  const position = positionsIn(order);
  const at = position(pageId);
  if (at === Number.MAX_SAFE_INTEGER) return null;

  const found = chapters.findIndex(
    (chapter) => startOf(chapter, position) === at
  );
  if (found < 0) return null;

  return chapters.filter((_, index) => index !== found);
}

/**
 * Leading decorations a pasted list may use. Only the prefix is stripped; the rest
 * of the line (product codes, lengths, remarks) is content.
 */
const BULLETS = "・･•‣∙-–—*+■□●○◎※>";

/** Pairs a whole line may be wrapped in, dropped as a pair and only as a pair */
const WRAPPERS: Array<[string, string]> = [
  ["『", "』"],
  ["「", "」"],
  ["【", "】"],
  ["〈", "〉"],
  ["《", "》"],
  ["〔", "〕"],
  ["＜", "＞"],
  ["<", ">"],
  ["[", "]"],
  ["（", "）"],
  ["(", ")"],
  ["｛", "｝"],
  ["{", "}"],
];

/** Whether open and close wrap the whole line as one balanced pair */
function wrapsWhole(line: string, open: string, close: string): boolean {
  if (
    line.length < open.length + close.length ||
    !line.startsWith(open) ||
    !line.endsWith(close)
  ) {
    return false;
  }

  let depth = 0;
  for (let i = 0; i < line.length; ) {
    if (line.startsWith(open, i)) {
      depth++;
      i += open.length;
    } else if (line.startsWith(close, i)) {
      depth--;
      i += close.length;
    } else {
      i++;
    }
    if (depth <= 0 && i < line.length) return false;
  }
  return depth === 0;
}

/** A line with one layer of wrapping taken off, or the line itself */
function unwrapped(line: string): string {
  for (let i = 0; i < WRAPPERS.length; i++) {
    const [open, close] = WRAPPERS[i];
    if (wrapsWhole(line, open, close)) {
      return line.slice(open.length, line.length - close.length).trim();
    }
  }
  return line;
}

/** One parsed chapter title with its source line. */
export interface ParsedChapterLine {
  /** Zero-based raw line index in the pasted text, including blank lines */
  line: number;
  /** Chapter title with leading bullets and wrapper pairs removed */
  title: string;
}

/**
 * Parsed titles with their raw line indices. Blank lines and lines emptied by
 * unwrapping are dropped.
 *
 * @param text - Pasted chapter list text, one title per line
 * @returns The parsed titles with their raw line indices
 */
export function parseChapterLines(text: string): ParsedChapterLine[] {
  const out: ParsedChapterLine[] = [];

  String(text ?? "")
    .split(/\r?\n/)
    .forEach((raw, line) => {
      let title = raw.trim();

      while (title.length > 0 && BULLETS.indexOf(title[0]) !== -1) {
        title = title.slice(1).trim();
      }

      let was = "";
      while (title !== was) {
        was = title;
        title = unwrapped(title);
      }

      if (title) out.push({ line, title });
    });

  return out;
}

/**
 * Adds several chapters atomically: if any start is invalid, duplicated or already
 * taken, nothing is returned. The result does not depend on entry order.
 *
 * @param chapters - Existing chapters
 * @param order - Page ids in reading order
 * @param entries - Page and title for each chapter to add
 * @returns The updated chapters, or null when any entry is invalid
 */
export function addChaptersAt(
  chapters: MangaReaderChapter[],
  order: string[],
  entries: Array<{ pageId: string; title: string }>
): MangaReaderChapter[] | null {
  let next = chapters;

  for (let i = 0; i < entries.length; i++) {
    const added = addChapterAt(
      next,
      order,
      entries[i].pageId,
      entries[i].title
    );
    if (!added) return null;
    next = added;
  }

  return next;
}

/** One row's change in a bulk chapter edit. */
export interface ChapterEdit {
  /** Page where the chapter currently starts, or null for a new chapter. */
  fromPageId: string | null;
  /** Page where the chapter should start. */
  startPageId: string;
  /** The chapter's new title. */
  title: string;
}

/**
 * Applies a batch of chapter edits atomically.
 *
 * Existing chapters named by `fromPageId` are kept with their new title and
 * start, omitted existing chapters are deleted, and entries with a null
 * `fromPageId` are added. Titles or deletions alone keep each surviving
 * chapter's page set. If any existing start moves, surviving chapters are
 * re-cut into contiguous runs between their final starts, matching
 * `moveChapterStart`; new chapters then take their runs from those starts.
 * Returns null when a start is unknown or duplicated, or an edit names a
 * chapter that does not start where it says.
 *
 * @param chapters - Existing chapters to edit
 * @param order - Page ids in reading order
 * @param entries - Desired kept, moved, added and titled chapters
 * @returns The updated chapters, or null when the edit is invalid
 */
export function editChaptersAt(
  chapters: MangaReaderChapter[],
  order: string[],
  entries: ChapterEdit[]
): MangaReaderChapter[] | null {
  const position = positionsIn(order);
  const chapterStarts = chapters.map((chapter) => startOf(chapter, position));
  const existing = new Map<number, MangaReaderChapter>();
  chapterStarts.forEach((at, index) => {
    if (at !== Number.MAX_SAFE_INTEGER && !existing.has(at)) {
      existing.set(at, chapters[index]);
    }
  });

  const starts = new Set<number>();
  const froms = new Set<number>();
  const keptEdits: Array<{ from: number; start: number; title: string }> = [];
  const newEntries: Array<{ pageId: string; start: number; title: string }> =
    [];
  let moved = false;

  for (const entry of entries) {
    const start = position(entry.startPageId);
    if (start === Number.MAX_SAFE_INTEGER || starts.has(start)) return null;
    starts.add(start);

    if (entry.fromPageId === null) {
      newEntries.push({
        pageId: entry.startPageId,
        start,
        title: entry.title,
      });
      continue;
    }

    const from = position(entry.fromPageId);
    if (
      from === Number.MAX_SAFE_INTEGER ||
      !existing.has(from) ||
      froms.has(from)
    ) {
      return null;
    }
    froms.add(from);
    if (from !== start) moved = true;
    keptEdits.push({ from, start, title: entry.title });
  }

  const added = newEntries.map(({ pageId, title }) => ({ pageId, title }));

  if (!moved) {
    const titles = new Map<number, string>();
    for (const edit of keptEdits) titles.set(edit.from, edit.title);
    const kept: MangaReaderChapter[] = [];
    chapters.forEach((chapter, index) => {
      const at = chapterStarts[index];
      if (at === Number.MAX_SAFE_INTEGER) {
        kept.push(chapter);
        return;
      }
      const title = titles.get(at);
      if (title === undefined) return;
      kept.push({ title, pages: chapter.pages });
    });
    return addChaptersAt(kept, order, added);
  }

  const recut = recutPlaced(
    [
      ...keptEdits.map((edit) => ({
        chapter: existing.get(edit.from) as MangaReaderChapter,
        at: edit.start,
        title: edit.title,
      })),
      ...newEntries.map((entry) => ({
        chapter: { title: entry.title, pages: [] },
        at: entry.start,
      })),
    ],
    order,
    position
  );
  const unplaced = chapters.filter(
    (_, index) => chapterStarts[index] === Number.MAX_SAFE_INTEGER
  );
  return [...recut, ...unplaced];
}

/**
 * The placed chapter listing this page, or null when none does.
 *
 * @param placed - Placed chapters to search
 * @param pageId - Page to look up
 * @returns The chapter listing the page, or null when none does
 */
export function chapterAt(
  placed: MangaReaderPlacedChapter[],
  pageId: string
): MangaReaderPlacedChapter | null {
  for (const chapter of placed) {
    if (chapter.pages.includes(pageId)) return chapter;
  }

  return null;
}
