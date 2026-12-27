/**
 * The reader settings: their schema, defaults, parsing and per-mode updates.
 *
 * **With the library rather than with the browser**, which is a departure from Stash
 * itself: the switches in the lightbox's own options menu (fit, zoom, scroll mode) are
 * per-browser interface settings, and these are not. The reason is that this plugin's
 * settings are one set — the managing half's and the reading half's — and they all live
 * in the plugin's configuration, where every browser reads the same thing. The cost is
 * real and worth stating: one menu now holds two kinds of setting, and the ones this
 * plugin put there follow the reader to another machine.
 *
 * **And per way of reading.** Everything in the options panel but the choice of mode itself
 * is kept three times over — one set for single pages, one for double, one for the column —
 * because the same switch does not mean the same thing in all three: a wheel that turns a
 * page is what a reader wants in front of a screen and is a jump in a column, where the plain
 * wheel is how the column is scrolled. So the stored object is the mode and a table of three
 * sets, and what the rest of the plugin reads is the set for the mode in hand — flat, one
 * value per name, because everything that reads a setting reads `settings.animation` and has no
 * business knowing there are three of each. The defaults for all three sets are written out
 * in `core/settings/settings.json`, beside every other plugin setting's default.
 *
 * There is no migration: a library with no settings in it reads as the defaults, the first
 * change writes the whole of them, and a settings object written by an older build — flat,
 * the way this one used to be — is not read at all. Doing more than that is a branch and a
 * write nobody asked for, to spare a few clicks in an install that had chosen something.
 *
 * @packageDocumentation
 */
import { settings } from "./state";
import { settingDefault } from "./registry";

/**
 * How the pages are laid out to be read.
 *
 * Three, and they are exclusive: one page at a time, two pages at a time (the pairing
 * rules are about *that*), or the whole gallery as one continuous column scrolled
 * downwards. It was a boolean — `doublePage` — and a third answer is what a boolean
 * cannot hold.
 */
export type MangaReaderReadingMode = "single" | "double" | "scroll";

/** The three ways of reading, in the order the panel offers them */
export const READING_MODES: MangaReaderReadingMode[] = [
  "single",
  "double",
  "scroll",
];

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

/** The four things a chord can be bound to, in the order the dropdowns offer them */
export const WHEEL_ACTIONS: MangaReaderWheelAction[] = [
  "off",
  "turn",
  "zoom",
  "scroll",
];

/** Which of the wheel's three chords an event is: the wheel, and it with shift or ctrl */
export type MangaReaderWheelGesture = "plain" | "shift" | "ctrl";

/** The three chords of the wheel, in the order the panel lists them */
export const WHEEL_GESTURES: MangaReaderWheelGesture[] = [
  "plain",
  "shift",
  "ctrl",
];

/** The wheel's three chords, one binding each */
export type MangaReaderWheelBindings = {
  [gesture in MangaReaderWheelGesture]: MangaReaderWheelAction;
};

/**
 * Whether a value — off a dropdown, or out of a hand-edited settings object — is one
 *
 * @param value - Value to check
 * @returns Whether the value is a wheel action.
 */
export function isWheelAction(value: unknown): value is MangaReaderWheelAction {
  return (
    value === "off" ||
    value === "turn" ||
    value === "zoom" ||
    value === "scroll"
  );
}

/** Which side the earlier page sits on and which edge turns forward. */
export type MangaReaderDirection = "rtl" | "ltr";

/** How a screen arrives when it replaces the one before it. */
export type MangaReaderAnimation = "none" | "fade" | "slide" | "flip";

/** How the reader's header behaves while a gallery is open. */
export type MangaReaderHeaderMode = "always" | "reserve" | "overlay";

/** How Stash's footer behaves while a gallery is open. */
export type MangaReaderFooterMode = MangaReaderHeaderMode | "hidden";

/** How a page chooses the width it is drawn at. */
export type MangaReaderFitMode = "screen" | "width" | "original";

/** The fit choices, in the order the panel offers them */
export const FIT_MODES: MangaReaderFitMode[] = ["screen", "width", "original"];

/** The fit rules in effect: the mode and whether smaller pages may grow. */
export interface MangaReaderFit {
  /** How pages choose their width */
  mode: MangaReaderFitMode;
  /** Whether a page smaller than the target width may be enlarged */
  scaleUp: boolean;
}

/** The header choices, in the order the panel offers them */
export const HEADER_MODES: MangaReaderHeaderMode[] = [
  "always",
  "reserve",
  "overlay",
];

/** The footer choices, in the order the panel offers them */
export const FOOTER_MODES: MangaReaderFooterMode[] = [
  ...HEADER_MODES,
  "hidden",
];

function isOneOf<T extends string>(
  values: readonly T[],
  value: unknown
): value is T {
  return values.includes(value as T);
}

/**
 * Whether a value is a header mode
 *
 * @param value - Value to check
 * @returns Whether the value is a header mode.
 */
export function isHeaderMode(value: unknown): value is MangaReaderHeaderMode {
  return isOneOf(HEADER_MODES, value);
}

/**
 * Whether a value is a footer mode
 *
 * @param value - Value to check
 * @returns Whether the value is a footer mode.
 */
export function isFooterMode(value: unknown): value is MangaReaderFooterMode {
  return isOneOf(FOOTER_MODES, value);
}

/** The duration of each animation, in milliseconds. */
export interface MangaAnimationDuration {
  /** Duration of the fade animation, in milliseconds */
  fade: number;
  /** Duration of the slide animation, in milliseconds */
  slide: number;
  /** Duration of the flip animation, in milliseconds */
  flip: number;
}

/** The animation choices, in the order the panel offers them */
export const ANIMATIONS: MangaReaderAnimation[] = [
  "none",
  "fade",
  "slide",
  "flip",
];

/**
 * Whether a value is an arrival animation
 *
 * @param value - Value to check
 * @returns Whether the value is an arrival animation.
 */
export function isAnimation(value: unknown): value is MangaReaderAnimation {
  return isOneOf(ANIMATIONS, value);
}

/**
 * Whether a value is a reading direction
 *
 * @param value - Value to check
 * @returns Whether the value is a reading direction.
 */
export function isDirection(value: unknown): value is MangaReaderDirection {
  return value === "ltr" || value === "rtl";
}

/**
 * **What a reader has set for one way of reading.**
 *
 * Everything in the lightbox's options panel except the way of reading itself, kept once
 * per mode. Which fields a mode has follows what its panel shows: the progress bar and
 * the wheel are in all three, the reading direction and animation belong to the screen
 * modes, the fit settings belong to single pages and the column, and the pairing rules
 * belong only to double pages. A mode's default in
 * `core/settings/settings.json`
 * has only the fields that mode uses.
 */
export interface MangaReaderProfile {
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
   * Whether the bar marks where each chapter begins.
   *
   * The ticks, and nothing else: the chapter menu in the header and the name the drag's
   * bubble says are about the chapters rather than about the bar, and they stay whatever
   * this says. Hidden with the bar, since there is nothing to draw them on then.
   */
  showChapterMarks: boolean;
  /**
   * How long the bar stays after the last thing that woke it, in milliseconds.
   *
   * Two of its values are not lengths of time, and are the two ends of the slider that sets
   * it: 0 is "only while the pointer is on it" — under which a turn does not bring the bar
   * out at all, since there would be nobody pointing at it — and -1 is "never hide".
   * Anything between them is how long it lingers. See PROGRESS_HOLD_MS and PROGRESS_NEVER
   * below.
   */
  progressIdleMs: number;
  /**
   * How the reader's header behaves: always shown, shown on hover with its space
   * kept, or shown on hover floating over the pages.
   */
  headerMode: MangaReaderHeaderMode;
  /**
   * How Stash's footer behaves: the three header choices, plus hidden completely.
   */
  footerMode: MangaReaderFooterMode;
  /** Whether Stash's previous and next arrows are shown */
  showArrows: boolean;
  /**
   * What each of the wheel's chords does — for the way of reading in hand, out of
   * `profiles[readingMode]`. See MangaReaderWheelBindings and wheel.ts.
   *
   * Flat here rather than nested, and that is the point of the shape: everything that *reads*
   * a setting reads it as one value per name — `settings.animation`, `settings.wheel.plain` — and
   * only this module knows that there are three of each.
   */
  wheel: MangaReaderWheelBindings;
  /** Which side the earlier page sits on and which edge turns forward; absent in the column. */
  direction?: MangaReaderDirection;
  /** How the screen arrives; absent in the column. */
  animation?: MangaReaderAnimation;
  /** How long each animation takes, in milliseconds; absent in the column. */
  duration?: MangaAnimationDuration;
  /** How pages choose their width; single pages and scroll mode only */
  fitMode?: MangaReaderFitMode;
  /** Whether pages smaller than the fitted width may be enlarged; single pages and scroll mode only */
  scaleUp?: boolean;
  /** Interval between automatic page turns, in milliseconds; screen modes only */
  autoPlayIntervalMs?: number;
  /** Speed of automatic scrolling, in pixels per second; scroll mode only */
  autoScrollSpeed?: number;
  /**
   * Whether manual interactions with the pages pause auto-play. When off, the
   * screen modes keep playing and reset the countdown on a manual turn, while the
   * column yields during manual scrolling and resumes once the input stops.
   */
  pauseOnInteraction: boolean;
  /** Whether the first page is given a screen of its own; double pages only. */
  coverAlone?: boolean;
  /** Whether a page wider than it is tall is taken for a spread; double pages only. */
  detectSpreads?: boolean;
}

/** A screen mode's profile: single pages and double pages share these */
export interface MangaReaderScreenProfile extends MangaReaderProfile {
  direction: MangaReaderDirection;
  animation: MangaReaderAnimation;
  duration: MangaAnimationDuration;
  autoPlayIntervalMs: number;
}

/** Double pages add the pairing rules */
export interface MangaReaderDoubleProfile extends MangaReaderScreenProfile {
  coverAlone: boolean;
  detectSpreads: boolean;
}

/** The scroll column adds the auto-scroll speed */
export interface MangaReaderScrollProfile extends MangaReaderProfile {
  autoScrollSpeed: number;
}

/** The three sets, one per way of reading, each with only the fields it uses */
export type MangaReaderProfiles = {
  /** The profile for single-page reading */
  single: MangaReaderScreenProfile;
  /** The profile for double-page reading */
  double: MangaReaderDoubleProfile;
  /** The profile for the continuous scroll column */
  scroll: MangaReaderScrollProfile;
};

/** The stored shape: the mode in hand and its table of per-mode profiles */
export interface MangaReaderStoredSettings {
  /** The reading mode currently in effect */
  readingMode: MangaReaderReadingMode;
  /** The profile for each reading mode */
  profiles: MangaReaderProfiles;
}

export interface MangaReaderSettings extends MangaReaderProfile {
  /** Which of the three ways the pages are laid out. See MangaReaderReadingMode */
  readingMode: MangaReaderReadingMode;
}

type ProfileTable = Record<MangaReaderReadingMode, MangaReaderProfile>;

const READER_DEFAULTS = settingDefault(
  "readerSettings"
) as MangaReaderStoredSettings;

const PROFILE_KEYS = Object.fromEntries(
  READING_MODES.map((mode) => [
    mode,
    Object.keys(READER_DEFAULTS.profiles[mode]),
  ])
) as Record<MangaReaderReadingMode, (keyof MangaReaderProfile)[]>;

/** The default duration table, taken from the registry defaults. */
export const DEFAULT_DURATION: MangaAnimationDuration = {
  ...READER_DEFAULTS.profiles.single.duration,
};

/** The range each animation duration slider offers, in milliseconds. */
export const ANIMATION_MIN_MS = 50;
/** Largest animation duration offered by the slider, in milliseconds. */
export const ANIMATION_MAX_MS = 2000;
/** Step between animation durations offered by the slider, in milliseconds. */
export const ANIMATION_STEP_MS = 50;

/** The two ends of the progress bar's idle slider, neither a length of time. */
export const PROGRESS_HOLD_MS = 0;
/** Progress-bar idle value that keeps the bar permanently visible. */
export const PROGRESS_NEVER = -1;

/** The longest progress-bar idle duration the slider offers. */
export const PROGRESS_IDLE_MAX_MS = 10000;

/** Default auto-play interval, taken from the registry defaults. */
export const AUTO_PLAY_INTERVAL_DEFAULT_MS =
  READER_DEFAULTS.profiles.single.autoPlayIntervalMs;
/** Shortest auto-play interval offered by the slider, in milliseconds. */
export const AUTO_PLAY_INTERVAL_MIN_MS = 1000;
/** Longest auto-play interval offered by the slider, in milliseconds. */
export const AUTO_PLAY_INTERVAL_MAX_MS = 60000;
/** Step between auto-play intervals offered by the slider, in milliseconds. */
export const AUTO_PLAY_INTERVAL_STEP_MS = 1000;

/** Default auto-scroll speed, taken from the registry defaults. */
export const AUTO_SCROLL_SPEED_DEFAULT =
  READER_DEFAULTS.profiles.scroll.autoScrollSpeed;
/** Slowest auto-scroll speed offered by the slider, in pixels per second. */
export const AUTO_SCROLL_SPEED_MIN = 10;
/** Fastest auto-scroll speed offered by the slider, in pixels per second. */
export const AUTO_SCROLL_SPEED_MAX = 500;
/** Step between auto-scroll speeds offered by the slider, in pixels per second. */
export const AUTO_SCROLL_SPEED_STEP = 10;

/** A profile copied deeply enough that a write never mutates the source */
function copyProfile(profile: MangaReaderProfile): MangaReaderProfile {
  return {
    ...profile,
    wheel: { ...profile.wheel },
    ...(profile.duration ? { duration: { ...profile.duration } } : {}),
  };
}

/**
 * Everything one way of reading is set to, as a reader who has never touched it has it.
 *
 * @param mode - Reading mode whose default profile is returned
 * @returns A deep enough copy of the mode's default profile.
 */
export function defaultProfile(
  mode: MangaReaderReadingMode
): MangaReaderProfile {
  return copyProfile(READER_DEFAULTS.profiles[mode]);
}

/** The settings a reader who has never been asked reads as, in the mode that opens first */
export const DEFAULT_SETTINGS: MangaReaderSettings = {
  readingMode: READER_DEFAULTS.readingMode,
  ...defaultProfile(READER_DEFAULTS.readingMode),
};

/** How long the progress bar waits before it hides, in milliseconds. */
export const PROGRESS_IDLE_MS = DEFAULT_SETTINGS.progressIdleMs;

/** Whether a value out of stored JSON is a plain object rather than anything else */
function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

/** Stored JSON as an object, or an empty one when it is anything else at all */
function settingsObject(raw: string): Record<string, unknown> {
  try {
    return asObject(JSON.parse(raw));
  } catch {
    // Not JSON: someone edited it by hand, or storage is holding another plugin's value.
    // Defaults are the only safe reading.
    return {};
  }
}

/**
 * Whether a value is one of the three reading modes
 *
 * @param value - Value to check
 * @returns Whether the value is a reading mode.
 */
export function isReadingMode(value: unknown): value is MangaReaderReadingMode {
  return isOneOf(READING_MODES, value);
}

/**
 * Whether a value is a scroll fit mode
 *
 * @param value - Value to check
 * @returns Whether the value is a fit mode.
 */
export function isFitMode(value: unknown): value is MangaReaderFitMode {
  return isOneOf(FIT_MODES, value);
}

/** Which of the three ways the pages are laid out, out of stored JSON */
function readMode(stored: Record<string, unknown>): MangaReaderReadingMode {
  const value = stored.readingMode;

  return isReadingMode(value) ? value : DEFAULT_SETTINGS.readingMode;
}

/** A profile's arrival animation, out of stored JSON */
function readAnimation(
  at: Record<string, unknown>,
  fallback: MangaReaderProfile
): MangaReaderAnimation | undefined {
  return isAnimation(at.animation) ? at.animation : fallback.animation;
}

/**
 * One way of reading, out of stored JSON.
 *
 * A hand-edited or half-written value must not leave the reader with a setting that is
 * neither true nor false, so every field is checked rather than trusted — and a field that
 * is absent, or of a shape this build does not know, falls back to that mode's default, which
 * is what makes adding one later harmless for a library that already has a stored object.
 */
function readProfile(
  stored: Record<string, unknown>,
  mode: MangaReaderReadingMode
): MangaReaderProfile {
  const fallback = defaultProfile(mode);
  const at = asObject(asObject(stored.profiles)[mode]);

  const flag = (key: keyof MangaReaderProfile): boolean =>
    typeof at[key] === "boolean"
      ? (at[key] as boolean)
      : fallback[key] === true;

  const clampInt = (value: number, min: number, max: number): number =>
    Math.min(Math.max(Math.round(value), min), max);

  const numberIn = (
    value: unknown,
    fallbackValue: number,
    min: number,
    max: number
  ): number =>
    typeof value === "number" && Number.isFinite(value)
      ? clampInt(value, min, max)
      : fallbackValue;

  /**
   * How long the bar stays, in milliseconds — with the two ends of it that are not lengths of
   * time: PROGRESS_HOLD_MS and PROGRESS_NEVER.
   *
   * A length past the top of the range is clamped rather than refused: a reader who edited
   * the file by hand meant "as long as possible" and not "the default". Only a value that is
   * not a number at all falls back.
   */
  const idleMs = (): number => {
    const value = at.progressIdleMs;

    if (typeof value !== "number" || !Number.isFinite(value)) {
      return fallback.progressIdleMs;
    }

    if (value === PROGRESS_NEVER || value === PROGRESS_HOLD_MS) return value;

    return clampInt(value, PROGRESS_HOLD_MS, PROGRESS_IDLE_MAX_MS);
  };

  const readDuration = (): MangaAnimationDuration => {
    const raw = asObject(at.duration);
    const defaults = fallback.duration ?? DEFAULT_DURATION;
    const durationOf = (key: keyof MangaAnimationDuration): number =>
      numberIn(raw[key], defaults[key], ANIMATION_MIN_MS, ANIMATION_MAX_MS);
    return {
      fade: durationOf("fade"),
      slide: durationOf("slide"),
      flip: durationOf("flip"),
    };
  };

  /** The three chords, each one checked on its own: one bad value is not three */
  const wheel = (): MangaReaderWheelBindings => {
    const bindings = asObject(at.wheel);
    const chords = { ...fallback.wheel };

    for (const gesture of WHEEL_GESTURES) {
      const value = bindings[gesture];
      if (isWheelAction(value)) chords[gesture] = value;
    }

    return chords;
  };

  const profile: MangaReaderProfile = {
    showProgress: flag("showProgress"),
    showChapterMarks: flag("showChapterMarks"),
    progressIdleMs: idleMs(),
    headerMode: isHeaderMode(at.headerMode)
      ? at.headerMode
      : fallback.headerMode,
    footerMode: isFooterMode(at.footerMode)
      ? at.footerMode
      : fallback.footerMode,
    showArrows: flag("showArrows"),
    pauseOnInteraction: flag("pauseOnInteraction"),
    wheel: wheel(),
  };

  const intervalMs = (): number =>
    numberIn(
      at.autoPlayIntervalMs,
      fallback.autoPlayIntervalMs ?? AUTO_PLAY_INTERVAL_DEFAULT_MS,
      AUTO_PLAY_INTERVAL_MIN_MS,
      AUTO_PLAY_INTERVAL_MAX_MS
    );

  const scrollSpeed = (): number =>
    numberIn(
      at.autoScrollSpeed,
      fallback.autoScrollSpeed ?? AUTO_SCROLL_SPEED_DEFAULT,
      AUTO_SCROLL_SPEED_MIN,
      AUTO_SCROLL_SPEED_MAX
    );

  if (mode !== "scroll") {
    profile.direction = isDirection(at.direction)
      ? at.direction
      : fallback.direction;
    profile.animation = readAnimation(at, fallback);
    profile.duration = readDuration();
    profile.autoPlayIntervalMs = intervalMs();
  }

  if (mode === "double") {
    profile.coverAlone = flag("coverAlone");
    profile.detectSpreads = flag("detectSpreads");
  } else {
    profile.fitMode = isFitMode(at.fitMode) ? at.fitMode : fallback.fitMode;
    profile.scaleUp = flag("scaleUp");
    if (mode === "scroll") profile.autoScrollSpeed = scrollSpeed();
  }

  return profile;
}

/** The three sets as they are stored, every field and cell filled from the defaults */
function storedProfiles(stored: Record<string, unknown>): ProfileTable {
  const profiles = {} as ProfileTable;

  for (const mode of READING_MODES) profiles[mode] = readProfile(stored, mode);

  return profiles;
}

/** The three sets, cloned so a write never mutates the live or default table */
function cloneProfiles(profiles: MangaReaderProfiles): ProfileTable {
  const out = {} as ProfileTable;

  for (const mode of READING_MODES) out[mode] = copyProfile(profiles[mode]);

  return out;
}

/** The settings for the mode in a stored table, as one flat object */
function activeOf(stored: MangaReaderStoredSettings): MangaReaderSettings {
  return {
    readingMode: stored.readingMode,
    ...stored.profiles[stored.readingMode],
  };
}

/**
 * One stored settings value, as the live structured object.
 *
 * Absent, empty or JSON of the wrong shape falls back to the defaults, just as the
 * old parser did for every field.
 *
 * @param raw - Stored JSON value, or any other value
 * @returns The live stored settings, with defaults filled in.
 */
export function parseReaderSettings(raw: unknown): MangaReaderStoredSettings {
  const stored = typeof raw === "string" ? settingsObject(raw) : {};
  return {
    readingMode: readMode(stored),
    profiles: storedProfiles(stored) as unknown as MangaReaderProfiles,
  };
}

let activeStored: MangaReaderStoredSettings | undefined;
let activeSettings: MangaReaderSettings = DEFAULT_SETTINGS;

/**
 * The settings for the mode in hand, out of the live structured state
 *
 * @returns The flat settings for the current reading mode.
 */
export function readSettings(): MangaReaderSettings {
  const stored = settings.readerSettings;
  if (stored !== activeStored) {
    activeStored = stored;
    activeSettings = activeOf(stored);
  }
  return activeSettings;
}

/**
 * The JSON string Stash keeps for the reader settings
 *
 * @param stored - Stored reader settings
 * @returns The JSON string for the stored settings.
 */
export function serializeReaderSettings(
  stored: MangaReaderStoredSettings
): string {
  return JSON.stringify(stored);
}

/**
 * Applies a partial change to the mode in hand, returning the whole table to store.
 *
 * Only the fields the caller named go into the active mode's profile, so switching
 * modes or changing one switch never copies fields over the other two sets.
 *
 * @param stored - Current stored settings
 * @param next - Partial change to apply
 * @returns The updated stored settings, or `stored` when nothing changed.
 */
export function applyReaderSettingsPatch(
  stored: MangaReaderStoredSettings,
  next: Partial<MangaReaderSettings>
): MangaReaderStoredSettings {
  const base = stored;
  const mode = isReadingMode(next.readingMode)
    ? next.readingMode
    : base.readingMode;
  const current = base.profiles[mode];
  let changed = mode !== base.readingMode;

  for (const key of PROFILE_KEYS[mode]) {
    if (key in next && next[key] !== current[key]) changed = true;
  }
  if (!changed) return base;

  const profiles = cloneProfiles(base.profiles);
  const profile = profiles[mode];
  for (const key of PROFILE_KEYS[mode]) {
    if (key in next) {
      (profile[key] as MangaReaderProfile[typeof key]) = next[
        key
      ] as MangaReaderProfile[typeof key];
    }
  }

  return {
    readingMode: mode,
    profiles: profiles as unknown as MangaReaderProfiles,
  };
}

/**
 * The fit mode in effect for settings in hand.
 *
 * Double pages never store a fit mode and keep the screen fit.
 *
 * @param settings - Settings in hand
 * @returns The effective fit mode
 */
export function readerFitMode(
  settings: Pick<MangaReaderProfile, "fitMode">
): MangaReaderFitMode {
  return settings.fitMode ?? "screen";
}

/**
 * The fit rules in effect for settings in hand.
 *
 * Double pages keep the screen fit and never read these fields; Original never scales,
 * so its effective scale-up is always off; the other modes follow the stored flag.
 *
 * @param settings - Settings in hand
 * @returns The effective fit mode and scale-up flag
 */
export function readerFit(settings: MangaReaderSettings): MangaReaderFit {
  const mode = readerFitMode(settings);
  return {
    mode,
    scaleUp: mode !== "original" && settings.scaleUp === true,
  };
}

/**
 * The auto-play interval in effect for settings in hand.
 *
 * @param settings - Settings in hand
 * @returns The interval between automatic page turns, in milliseconds
 */
export function readerAutoPlayInterval(
  settings: Pick<MangaReaderProfile, "autoPlayIntervalMs">
): number {
  return settings.autoPlayIntervalMs ?? AUTO_PLAY_INTERVAL_DEFAULT_MS;
}

/**
 * The auto-scroll speed in effect for settings in hand.
 *
 * @param settings - Settings in hand
 * @returns The scrolling speed, in pixels per second
 */
export function readerAutoScrollSpeed(
  settings: Pick<MangaReaderProfile, "autoScrollSpeed">
): number {
  return settings.autoScrollSpeed ?? AUTO_SCROLL_SPEED_DEFAULT;
}

/**
 * The active screen profile's duration table, falling back to the registry default.
 *
 * @param settings - Settings in hand
 * @returns The active mode's duration table, or the default.
 */
export function readerDuration(
  settings: MangaReaderSettings
): MangaAnimationDuration {
  return settings.duration ?? DEFAULT_DURATION;
}

/**
 * The configured duration for one animation, falling back to the registry default.
 *
 * @param settings - Settings in hand
 * @param animation - Animation whose duration is read
 * @returns The configured duration for the animation, in milliseconds.
 */
export function animationDuration(
  settings: MangaReaderSettings,
  animation: keyof MangaAnimationDuration
): number {
  return readerDuration(settings)[animation];
}

/**
 * Whether the screen modes turn toward the left; the column keeps its old mapping.
 *
 * @param settings - Settings in hand
 * @returns Whether the screen modes turn toward the left.
 */
export function turnsLeft(settings: MangaReaderSettings): boolean {
  return settings.readingMode !== "scroll" && settings.direction === "rtl";
}
