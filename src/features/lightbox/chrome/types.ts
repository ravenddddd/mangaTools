/**
 * The header's public state and callbacks.
 *
 * @packageDocumentation
 */
import type { MangaReaderPlacedChapter } from "@/features/chapters/chapters";
import type { MangaReaderSettings } from "@/core/settings/reader";

/** What the header shows, and what its buttons do */
export interface ChromeHandlers {
  /**
   * The chapter the reader asked for, by its place in the gallery's pages
   *
   * @param at - The chapter's place in the gallery's pages
   */
  onChapter(at: number): void;
  /**
   * A setting changed — written by the caller, which owns them
   *
   * @param next - The settings to change
   */
  onSetting(next: Partial<MangaReaderSettings>): void;
  /** Back to the fitted size, from whatever the pages have been zoomed to */
  onResetZoom(): void;
  /** Close, by Stash's own path */
  onClose(): void;
}

/** Everything the header draws from, gathered once per pass */
export interface ChromeState {
  /** Where the page sits in the gallery's pages, and how many there are — both one-based */
  number: number;
  /** How many pages the gallery has, one-based */
  total: number;
  /** The chapter this image is in, or null when it is in none */
  chapter: MangaReaderPlacedChapter | null;
  /** Chapters placed in reading order, for the chapter menu */
  placed: MangaReaderPlacedChapter[];
  /** The reader settings shown and changed by the header */
  settings: MangaReaderSettings;
  /** Whether the pages are zoomed, which is when there is a zoom to reset */
  zoomed: boolean;
  /** Current interface locale, so a language change redraws the labels */
  locale: string;
  /** Callbacks the header's controls invoke */
  handlers: ChromeHandlers;
}
