/**
 * Where a gallery's chapters are, in the order it is being read.
 *
 * Pure data and pure functions: no PluginAPI, no DOM. Each chapter is a name and
 * a set of page ids under `plugin.mangaTools.chapters`, because Stash's
 * `image_index` counts path order and breaks under any other sort.
 *
 * Membership is stored; display order is not. The reader places a chapter at its
 * earliest page on screen, so the same list works in every sort. A page in no
 * chapter is normal. A gallery without a stored field falls back to Stash's
 * integer runs (see chaptersFromStash); reading writes nothing.
 */
import type { MangaReaderPage } from "@/features/lightbox/layout/spreads";

/** A chapter as this plugin stores it: a name and the ids of its pages. */
export interface MangaReaderChapter {
  /** May be empty; Stash allows an unnamed chapter. */
  title: string;
  /**
   * Page ids in the identity in use: image ids normally, file ids in physical
   * mode. A set, not a sequence; parseField and serializeChapters map the stored
   * `images` / `files` keys.
   */
  images: string[];
}

/** A chapter placed in the order currently on screen. */
export interface MangaReaderPlacedChapter extends MangaReaderChapter {
  /** Index of its earliest page on screen */
  at: number;
  /** Index of its latest page, measured from its own images */
  to: number;
}

/**
 * Stored shape version. Any other value is unreadable and falls back to Stash's
 * chapters rather than acting on a shape this build does not know.
 */
export const CHAPTERS_VERSION = 1;

/**
 * File-identity version used while physical pages are on. Rows carry both `files`
 * (file occurrences) and derived `images`, so readers with physical mode off can
 * still draw them.
 */
export const CHAPTERS_VERSION_FILES = 2;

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

interface ParsedField {
  version: typeof CHAPTERS_VERSION | typeof CHAPTERS_VERSION_FILES;
  chapters: MangaReaderChapter[];
}

/**
 * A stored chapters field as far as it can be read, or null when it is not ours.
 *
 * Null covers an absent, hand-edited or unknown-version value; an empty array is
 * a deliberately cleared gallery. Entries are kept as far as they can be read.
 */
function parseField(raw: string | null, physical: boolean): ParsedField | null {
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
  const version = stored.v;
  if (version !== CHAPTERS_VERSION && version !== CHAPTERS_VERSION_FILES) {
    return null;
  }
  if (!Array.isArray(stored.chapters)) return null;

  const chapters: MangaReaderChapter[] = [];
  for (const entry of stored.chapters) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as StoredChapterRow;

    // v2 in physical mode reads `files`; other combinations read `images`. A v2
    // row without `files` falls back to `images` rather than losing the chapter.
    const source =
      physical && version === CHAPTERS_VERSION_FILES && Array.isArray(row.files)
        ? row.files
        : row.images;
    if (!Array.isArray(source)) continue;

    const ids: string[] = [];
    for (const id of source) {
      if (typeof id === "string" || typeof id === "number") {
        ids.push(String(id));
      }
    }

    chapters.push({
      title: typeof row.title === "string" ? row.title : "",
      images: ids,
    });
  }

  return { version, chapters };
}

/**
 * A stored chapters field as the current mode reads it, or null when unreadable.
 * Converts v1 image ids to file ids when `physical` is true.
 */
export function readChapters(
  raw: string | null,
  pages: MangaReaderPage[],
  physical: boolean
): MangaReaderChapter[] | null {
  const parsed = parseField(raw, physical);
  if (!parsed) return null;

  if (physical && parsed.version === CHAPTERS_VERSION) {
    return toFileChapters(parsed.chapters, pages);
  }

  return parsed.chapters;
}

/**
 * Image-id chapters as file-id chapters: each image becomes its first occurrence
 * in the page list. Unmatched ids are dropped from the membership, not the chapter.
 */
export function toFileChapters(
  chapters: MangaReaderChapter[],
  pages: MangaReaderPage[]
): MangaReaderChapter[] {
  const first = new Map<string, string>();
  for (const page of pages) {
    const imageId = page.imageId || page.id;
    if (!first.has(imageId)) first.set(imageId, page.id);
  }

  return chapters.map((chapter) => {
    const files: string[] = [];
    for (const imageId of chapter.images) {
      const fileId = first.get(imageId);
      if (fileId !== undefined) files.push(fileId);
    }

    return { title: chapter.title, images: files };
  });
}

/**
 * A chapter list as the field's own JSON string, the inverse of parseField. Keys
 * are written in a fixed order so the same chapters always produce the same bytes.
 */
export function serializeChapters(
  chapters: MangaReaderChapter[],
  physical = false,
  pages: MangaReaderPage[] = []
): string {
  const imageOf = new Map<string, string>();
  for (const page of pages) imageOf.set(page.id, page.imageId || page.id);

  return JSON.stringify({
    v: physical ? CHAPTERS_VERSION_FILES : CHAPTERS_VERSION,
    chapters: chapters.map((chapter) => {
      const ids = chapter.images.map((id) => String(id));

      if (!physical) {
        return {
          title: typeof chapter.title === "string" ? chapter.title : "",
          images: ids,
        };
      }

      // Both identities are written: `files` is the precise one, `images` is what
      // a reader with the setting off draws — and what keeps the field usable if
      // the setting is turned back off. A file the page list does not name has no
      // image to record, so it contributes none.
      const images = [
        ...new Set(
          ids
            .map((id) => imageOf.get(id))
            .filter((imageId): imageId is string => imageId !== undefined)
        ),
      ];

      return {
        title: typeof chapter.title === "string" ? chapter.title : "",
        files: ids,
        images,
      };
    }),
  });
}

/**
 * Stash's chapter rows translated to runs of path-ordered image ids. Each row runs
 * from its start to the next start (or the end); rows whose start falls outside
 * `pathIds` are dropped. Pure translation; writes nothing.
 */
export function chaptersFromStash(
  rows: { title?: unknown; image_index?: unknown }[] | null | undefined,
  pathIds: string[]
): MangaReaderChapter[] {
  if (!Array.isArray(rows)) return [];

  // By start, because the runs are read off consecutive pairs — and Stash's own
  // order is not something to rely on for that.
  const starts: { title: string; index: number }[] = [];
  for (const row of rows) {
    const index = Number(row?.image_index);
    if (!Number.isInteger(index) || index < 1 || index > pathIds.length)
      continue;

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
      images: pathIds.slice(start.index - 1, end),
    };
  });
}

/**
 * Places each chapter at its earliest page in this order and records its latest
 * page. Chapters with no page on screen are dropped; ties keep input order.
 */
export function placeChapters(
  chapters: MangaReaderChapter[],
  pages: MangaReaderPage[]
): MangaReaderPlacedChapter[] {
  const position = new Map<string, number>();
  for (let i = 0; i < pages.length; i++) {
    if (!position.has(pages[i].id)) position.set(pages[i].id, i);
  }

  const placed: MangaReaderPlacedChapter[] = [];
  for (const chapter of chapters) {
    let at = -1;
    let to = -1;
    for (const id of chapter.images) {
      const index = position.get(id);
      if (index === undefined) continue;
      if (at < 0 || index < at) at = index;
      if (index > to) to = index;
    }

    if (at < 0) continue;
    placed.push({ title: chapter.title, images: chapter.images, at, to });
  }

  placed.sort((a, b) => a.at - b.at);
  return placed;
}

/** Page id to position; unknown ids sort last rather than being dropped. */
function positionsIn(order: string[]): (id: string) => number {
  const position = new Map<string, number>();
  for (let i = 0; i < order.length; i++) {
    if (!position.has(order[i])) position.set(order[i], i);
  }

  return (id) => position.get(id) ?? Number.MAX_SAFE_INTEGER;
}

/** Where a chapter begins in an order: the position of its earliest page */
function startOf(
  chapter: MangaReaderChapter,
  position: (id: string) => number
): number {
  let at = Number.MAX_SAFE_INTEGER;
  for (const id of chapter.images) {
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
        images: [...chapter.images].sort((a, b) => position(a) - position(b)),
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
    images: chapter.images.filter((id) => {
      const index = position(id);
      return index < at || index >= end;
    }),
  }));

  return inOrder([...rest, { title, images: order.slice(at, end) }], position);
}

/** Renames the chapter beginning at this page without changing its pages. */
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
    index === found ? { title, images: chapter.images } : chapter
  );
}

/**
 * Moves the chapter starting at `fromPageId` to start at `toPageId`, re-cutting
 * chapters into runs between their starts. Null if either page is unknown, the
 * chapter does not start at `fromPageId`, another chapter starts at `toPageId`, or
 * the destination is its current start. Re-cutting absorbs an unowned gap into the
 * preceding chapter, unlike a plain removal.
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
  const taken = chapters.some(
    (chapter, index) => index !== moved && startOf(chapter, position) === to
  );
  if (taken) return null;

  // Everything the order can place, re-cut; then whatever it cannot, kept as it
  // was and kept last.
  const placed = chapters
    .map((chapter, index) => ({
      chapter,
      index,
      at: index === moved ? to : startOf(chapter, position),
    }))
    .filter((entry) => entry.at !== Number.MAX_SAFE_INTEGER)
    .sort((a, b) => (a.at === b.at ? a.index - b.index : a.at - b.at));

  const runs = placed.map((entry, i) => ({
    title: entry.chapter.title,
    images: order.slice(
      entry.at,
      i + 1 < placed.length ? placed[i + 1].at : order.length
    ),
  }));

  const unplaced = chapters.filter(
    (chapter) => startOf(chapter, position) === Number.MAX_SAFE_INTEGER
  );

  return [...runs, ...unplaced];
}

/**
 * Removes the chapter beginning at this page; its pages become unowned rather than
 * joining the previous chapter. Only an exact start matches, so a stale form
 * cannot delete a different chapter.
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

/** A line with one layer of wrapping taken off, or the line itself */
function unwrapped(line: string): string {
  for (let i = 0; i < WRAPPERS.length; i++) {
    const open = WRAPPERS[i][0];
    const close = WRAPPERS[i][1];
    if (
      line.length >= open.length + close.length &&
      line.startsWith(open) &&
      line.endsWith(close)
    ) {
      return line.slice(open.length, line.length - close.length).trim();
    }
  }
  return line;
}

/**
 * Titles from a pasted list, one per line, with leading bullets and whole-line
 * bracket wrappers removed. Blank lines and lines emptied by unwrapping are dropped.
 */
export function parseChapterList(text: string): string[] {
  const out: string[] = [];

  String(text ?? "")
    .split(/\r?\n/)
    .forEach((raw) => {
      let line = raw.trim();

      while (line.length > 0 && BULLETS.indexOf(line[0]) !== -1) {
        line = line.slice(1).trim();
      }

      let was = "";
      while (line !== was) {
        was = line;
        line = unwrapped(line);
      }

      if (line) out.push(line);
    });

  return out;
}

/**
 * Adds several chapters atomically: if any start is invalid, duplicated or already
 * taken, nothing is returned. The result does not depend on entry order.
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

/** The placed chapter listing this page, or null when none does. */
export function chapterAt(
  placed: MangaReaderPlacedChapter[],
  pageId: string
): MangaReaderPlacedChapter | null {
  for (const chapter of placed) {
    if (chapter.images.includes(pageId)) return chapter;
  }

  return null;
}

// Exported for the unit tests, which exercise the translation directly.
