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
  /** Starts or pauses auto-play */
  onToggleAutoPlay(): void;
  /** Back to the fitted size, from whatever the pages have been zoomed to */
  onResetZoom(): void;
  /** Close, by Stash's own path */
  onClose(): void;
}

/** Fields the header needs in both its loading and loaded states. */
interface ChromeStateCommon {
  /** The reader settings shown and changed by the header */
  settings: MangaReaderSettings;
  /** Current interface locale, so a language change redraws the labels */
  locale: string;
  /** Whether auto-play is running, which the header's play button reflects */
  autoPlay: boolean;
  /** Callbacks the header's controls invoke */
  handlers: ChromeHandlers;
}

/** The header while the gallery is still being read; only the static controls are known yet. */
export interface LoadingChromeState extends ChromeStateCommon {
  /** Marks the loading state; there is no page count or chapter yet. */
  loading: true;
}

/** The header with the gallery's pages and chapters in hand. */
export interface LoadedChromeState extends ChromeStateCommon {
  /** Marks the loaded state. */
  loading: false;
  /** Where the page sits in the gallery's pages, and how many there are — both one-based */
  number: number;
  /** How many pages the gallery has, one-based */
  total: number;
  /** The chapter this image is in, or null when it is in none */
  chapter: MangaReaderPlacedChapter | null;
  /** Chapters placed in reading order, for the chapter menu */
  placed: MangaReaderPlacedChapter[];
  /** Whether the pages are zoomed, which is when there is a zoom to reset */
  zoomed: boolean;
}

/** Everything the header draws from, gathered once per pass */
export type ChromeState = LoadingChromeState | LoadedChromeState;
