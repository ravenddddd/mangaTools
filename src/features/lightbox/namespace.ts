/**
 * The settings the reader half keeps, the shape of what it is reading, and the
 * namespace it publishes its own logic on.
 *
 * Stash's API is declared once for the whole plugin, in `../plugin-api`: the two
 * halves are one bundle now, and a second `IPluginApi` in the same program does
 * not compile — TypeScript refuses two declarations of `window.PluginApi` with
 * different types, which is what two hand-written interfaces for one API are.
 * What is left here is what belongs to this half alone.
 *
 * This file is the types' home only; the reader's modules export the functions
 * themselves and import each other directly.
 */
import type { GalleryFileScope } from "../../core/gallery-files";
import type { MangaReaderPlacedChapter } from "../chapters/chapters";
import type { MangaReaderPage, MangaReaderScreen } from "./layout/spreads";
import type { LightboxImage } from "./stash/stash-lightbox";

/**
 * The order the lightbox is showing its images in — see lightboxOrder in
 * stash-lightbox.ts for where it comes from and why it is not always path.
 */
export interface MangaReaderOrder {
  sort: string;
  direction: "ASC" | "DESC";
}

/** Just the settings the reader keeps. See settings.ts. */
/**
 * How the pages are laid out to be read.
 *
 * Three, and they are exclusive: one page at a time, two pages at a time (the pairing
 * rules are about *that*), or the whole gallery as one continuous column scrolled
 * downwards. It was a boolean — `doublePage` — and a third answer is what a boolean
 * cannot hold.
 */
export type MangaReaderReadingMode = "single" | "double" | "scroll";

/**
 * What one of the wheel's three chords is bound to.
 *
 * Four answers and no more. There is no "auto" for the panel to show and the settings to
 * hide, because *everything* is kept per reading mode — see MangaReaderProfile — so there is
 * nothing for a mode-dependent value to mean. What a word means still depends on the mode it
 * is used in ("scroll" pans a zoomed page where one is read a screen at a time, and is the
 * browser's own scrolling in a column), and that is wheel.ts's business rather than the
 * settings'.
 */
export type MangaReaderWheelAction = "off" | "turn" | "zoom" | "scroll";

/** Which of the wheel's three chords an event is: the wheel, and it with shift or ctrl */
export type MangaReaderWheelGesture = "plain" | "shift" | "ctrl";

/** The wheel's three chords, one binding each */
export type MangaReaderWheelBindings = {
  [gesture in MangaReaderWheelGesture]: MangaReaderWheelAction;
};

/**
 * **What a reader has set for one way of reading.**
 *
 * Everything in the lightbox's options panel except the way of reading itself: how the pages
 * are paired, how a screen arrives, what the progress bar does, and what the wheel's three
 * chords are bound to. Switching the way you are reading switches which of these three sets
 * the panel is showing and editing, which is what the note beside the Reading group says —
 * a wheel that turns a page is right in front of a screen and is a jump in a column, and one
 * set of settings cannot be both.
 *
 * The pairing's own three are in here too, and are only ever *read* while two pages are being
 * paired. They are here because the rule is worth more than the exception: everything but the
 * mode chooser is per mode.
 */
export interface MangaReaderProfile {
  coverAlone: boolean;
  detectSpreads: boolean;
  offset: boolean;
  fade: boolean;
  showProgress: boolean;
  showChapterMarks: boolean;
  progressIdleMs: number;
  wheel: MangaReaderWheelBindings;
}

/** The three sets, one per way of reading. See MangaReaderProfile */
export type MangaReaderProfiles = {
  [mode in MangaReaderReadingMode]: MangaReaderProfile;
};

/** What a chord does once the mode and the reader's setting have both been asked */
export type MangaReaderWheelEffect =
  | "turn"
  | "zoom"
  | "pan"
  | "scroll"
  | "none";

export interface MangaReaderSettings {
  /** Which of the three ways the pages are laid out. See MangaReaderReadingMode */
  readingMode: MangaReaderReadingMode;
  /** Whether the first page is given a screen of its own. */
  coverAlone: boolean;
  /** Whether a page wider than it is tall is taken for a spread. */
  detectSpreads: boolean;
  /** Whether a screen fades in at all. The length is FADE_MS, and is not a choice. */
  fade: boolean;
  /**
   * Whether the pairing starts one page over, for a gallery whose pages are grouped
   * wrongly — the escape hatch for a page that was taken for a spread and was not
   * one. Remembered for the browser rather than for the gallery: it is a reading
   * preference, and a reader who needs it needs it for the scan they are reading
   * rather than for one book.
   */
  offset: boolean;
  /**
   * Whether the progress bar is drawn at all.
   *
   * It is the reader's own furniture rather than Stash's, and this is the switch a
   * reader who does not want it has. In the column it is also the only place the
   * reader's position is shown — the browser's own scrollbar is hidden there — which is
   * why this is off by choice and on by default rather than the other way round.
   */
  showProgress: boolean;
  /**
   * How long the bar stays after the last thing that woke it, in milliseconds.
   *
   * Two of its values are not lengths of time, and are the two ends of the slider that sets
   * it: 0 is "only while the pointer is on it" — under which a turn does not bring the bar
   * out at all, since there would be nobody pointing at it — and -1 is "never hide".
   * Anything between them is how long it lingers. See PROGRESS_HOLD_MS and PROGRESS_NEVER
   * in progress.ts, which is where the bar reads it.
   */
  progressIdleMs: number;
  /**
   * What each of the wheel's chords does — for the way of reading in hand, out of
   * `profiles[readingMode]`. See MangaReaderWheelBindings and wheel.ts.
   *
   * Flat here rather than nested, and that is the point of the shape: everything that *reads*
   * a setting reads it as one value per name — `settings.fade`, `settings.wheel.plain` — and
   * only this module and settings.ts know that there are three of each.
   */
  wheel: MangaReaderWheelBindings;
  /**
   * Whether the bar marks where each chapter begins.
   *
   * The ticks, and nothing else: the chapter menu in the header and the name the drag's
   * bubble says are about the chapters rather than about the bar, and they stay whatever
   * this says. Hidden with the bar, since there is nothing to draw them on then.
   */
  showChapterMarks: boolean;
}

/** What is being read: the pages, where the reader is, and where its chapters are. */
export interface MangaReaderGallery {
  id: string;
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
  screens: MangaReaderScreen[];
  /**
   * Whether those screens were laid out with two pages a screen.
   *
   * The screens are a function of the settings, so a cached gallery is only good for
   * the settings it was laid out under. Without this, a gallery read once and opened
   * again after a switch was moved would be drawn the old way — the cache outliving
   * the settings it was built from.
   *
   * The four that decide a layout, as one string, rather than a flag per setting: the
   * question the pass asks is "were these cut by what is set now", and a fifth setting
   * added to the layout has to change the answer without anyone remembering to add it
   * here. See pairingKey in takeover.ts.
   */
  pairedWith: string;
  /**
   * The gallery's chapters, placed in the order the pages came back in.
   *
   * Placed once, at the only moment the order is known — a gallery is fetched when
   * the lightbox opens, and changing the list's sort behind it reopens it. See
   * placeChapters.
   */
  chapters: MangaReaderPlacedChapter[];
  /**
   * The physical scope this gallery's pages were read from, and how many files the
   * server counted — present only when the pages are file occurrences.
   *
   * Kept so a cached gallery can be revalidated with the right question: a file
   * count, where the deduped mode asks `image_count`. See revalidate in takeover.ts.
   */
  fileScope?: GalleryFileScope;
  fileTotal?: number;
}

/**
 * The reader half's own types, shared by its modules.
 *
 * The functions live where they are implemented and are imported directly; this
 * module only holds the shapes those modules agree on.
 */

/** The one namespace object, created here because this module is the types' home */
