/**
 * The wheel: which chord the reader used, what they have bound it to, and what that means.
 *
 * Three chords — the wheel, and the same wheel with shift or ctrl held — and each of them
 * can be bound to one of three things, or turned off. **Bound per reading mode**: a wheel
 * that turns a page is what a reader wants in front of a screen, and is a jump in a column
 * where the plain wheel is how the column is scrolled, so the bindings are kept in a table
 * of three modes by three chords and the panel edits the row of whichever mode is on.
 *
 * What a *word* means still depends on the mode it is used in — "scroll" is a pan of a
 * zoomed page where the pages are fitted to a screen, and the browser's own scrolling where
 * they are a column — and that is the whole of what is left here.
 *
 * Nothing in this module touches the DOM or the settings: `reader-input.ts` asks it what a
 * wheel event should do and then does it, and `chrome/settings-panel.tsx` asks it for
 * the table the panel draws.
 *
 * @packageDocumentation
 */
import type {
  MangaReaderWheelAction,
  MangaReaderWheelBindings,
  MangaReaderWheelGesture,
} from "@/core/settings/reader";
import type { MangaReaderWheelEffect } from "@/features/lightbox/types";
import { VIEW_PAN_STEP, VIEW_STEP } from "@/features/lightbox/layout/zoom";

/**
 * Which of the three chords a wheel event is, ctrl taking precedence over shift.
 *
 * @param wheel - The wheel event, read for its modifier keys
 * @returns The chord the event belongs to
 */
export function wheelGesture(wheel: {
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}): MangaReaderWheelGesture {
  if (wheel.ctrlKey || wheel.metaKey) return "ctrl";
  return wheel.shiftKey ? "shift" : "plain";
}

/**
 * How much wheel travel turns one screen. A mouse notch is about 100px, so a
 * notch is a page. A trackpad sends a burst of small events per flick, and one
 * page per event would cross a book in a flick.
 */
export const WHEEL_TURN = 100;

const WHEEL_LINE_PX = WHEEL_TURN / 3;
const WHEEL_PAGE_PX = WHEEL_TURN;
/** Deltas below this many pixels are trackpad/follow-up events, scaled smoothly */
const WHEEL_FINE_DELTA = 8;
/** Stash's divisor for fine-delta zoom */
const WHEEL_ZOOM_FACTOR = 700;
/** Stash's divisor for fine-delta pan */
const WHEEL_PAN_FACTOR = 2;

/**
 * How far a wheel event travelled, in pixels, and which way. Prefer `deltaY`.
 * Some browsers put shift-wheel travel on `deltaX`, and a trackpad sending both
 * is vertical. `deltaMode` 1 is lines (Firefox), 2 is whole pages.
 *
 * @param wheel - The wheel event whose deltas and delta mode are read
 * @returns The signed travel in pixels
 */
export function wheelDelta(wheel: {
  deltaX: number;
  deltaY: number;
  deltaMode?: number;
}): number {
  const delta = wheel.deltaY || wheel.deltaX;
  if (wheel.deltaMode === 1) return delta * WHEEL_LINE_PX;
  if (wheel.deltaMode === 2) return delta * WHEEL_PAGE_PX;
  return delta;
}

/**
 * The zoom multiplier for one wheel event's normalised delta
 *
 * @param delta - The wheel event's normalised delta in pixels
 * @returns The zoom multiplier for the event
 */
export function wheelZoomFactor(delta: number): number {
  if (Math.abs(delta) < WHEEL_FINE_DELTA) return 1 - delta / WHEEL_ZOOM_FACTOR;
  return delta < 0 ? VIEW_STEP : 1 / VIEW_STEP;
}

/**
 * The pan distance for one wheel event's normalised delta
 *
 * @param delta - The wheel event's normalised delta in pixels
 * @returns The signed pan distance for the event
 */
export function wheelPanDistance(delta: number): number {
  if (Math.abs(delta) < WHEEL_FINE_DELTA) return -delta / WHEEL_PAN_FACTOR;
  return delta < 0 ? VIEW_PAN_STEP : -VIEW_PAN_STEP;
}

/**
 * What a chord actually does, once the mode has been asked as well.
 *
 * Four answers, and two pairs of them are only the same word: "pan" is a transform over
 * pages fitted to a screen, which is what "scroll" means there; "scroll" is the browser's
 * own scrolling, which is what it means in the column — handed over rather than done,
 * because the browser's smooth scrolling is better than anything this plugin would write.
 * "None" is the chord turned off: the event is taken and nothing is done with it, so that
 * off means off in every mode rather than in the two that have something to scroll.
 *
 * "Turn" is the same turn every other way of asking for one makes — `turnBy`, which is a
 * screen where a screen is read and the next page's row in the column. A wheel is a
 * continuous device, which is why the column's *plain* wheel is bound to scrolling rather
 * than to this; a reader who binds a chord to it there has asked for pages, and gets them.
 *
 * @param action - The action the active mode binds this chord to
 * @param scrolling - Whether the active mode scrolls a column rather than fitted pages
 * @returns The effect the chord has in the active mode
 */
export function wheelEffect(
  action: MangaReaderWheelAction,
  scrolling: boolean
): MangaReaderWheelEffect {
  if (action === "off") return "none";
  if (action === "turn") return "turn";
  if (action === "zoom") return "zoom";
  return scrolling ? "scroll" : "pan";
}

/**
 * The three chords with one of them rebound, which is how the panel writes a choice
 *
 * @param wheel - The current bindings
 * @param gesture - The chord being rebound
 * @param action - The action to bind it to
 * @returns The bindings with the chord rebound
 */
export function withWheelAction(
  wheel: MangaReaderWheelBindings,
  gesture: MangaReaderWheelGesture,
  action: MangaReaderWheelAction
): MangaReaderWheelBindings {
  return { ...wheel, [gesture]: action };
}
