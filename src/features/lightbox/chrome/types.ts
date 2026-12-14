/** The header's public state and callbacks. */
import type {
  MangaReaderChapter,
  MangaReaderPlacedChapter,
} from "@/features/chapters/chapters";
import type { MangaReaderSettings } from "@/features/lightbox/types";
import type { LightboxImage } from "@/features/lightbox/stash/stash-lightbox";

/** What the header shows, and what its buttons do */
export interface ChromeHandlers {
  /** The chapter the reader asked for, by its place in the gallery's pages */
  onChapter(at: number): void;
  /** A setting changed — written by the caller, which owns them */
  onSetting(next: Partial<MangaReaderSettings>): void;
  /** The pairing shift, which is a reading preference like the rest of them */
  onOffset(next: boolean): void;
  /** Back to the fitted size, from whatever the pages have been zoomed to */
  onResetZoom(): void;
  /** Close, by Stash's own path */
  onClose(): void;
}

/** Everything the header draws from, gathered once per pass */
export interface ChromeState {
  /** The image being shown, or null before any is */
  image: LightboxImage | null;
  /** Where it sits in the gallery's pages, and how many there are — both one-based */
  number: number;
  total: number;
  /** The chapter this image is in, or null when it is in none */
  chapter: MangaReaderPlacedChapter | null;
  chapters: MangaReaderChapter[];
  placed: MangaReaderPlacedChapter[];
  settings: MangaReaderSettings;
  /** Whether the pages are zoomed, which is when there is a zoom to reset */
  zoomed: boolean;
  handlers: ChromeHandlers;
}
