/**
 * The header and footer visibility modes, and the hover and touch gestures that
 * bring a hidden bar back.
 *
 * The stylesheet owns what each mode looks like. This module owns which mode is
 * on the lightbox, which hover-mode bar is revealed right now, and the timers
 * that put it away again. Bars with the `always` mode are always shown and take
 * no part in any of it.
 *
 * @packageDocumentation
 */
import type {
  MangaReaderFooterMode,
  MangaReaderHeaderMode,
} from "@/core/settings/reader";
import { CLASS_BAR, progressScrubbing } from "./progress";

/** Class on the plugin's reader header host. */
export const CLASS_CHROME = "manga-reader-chrome";
/** Class on the lightbox while the header keeps its height and hides its contents */
export const CLASS_HEADER_RESERVE = "manga-reader-header-reserve";
/** Class on the lightbox while the header floats over the picture area */
export const CLASS_HEADER_OVERLAY = "manga-reader-header-overlay";
/** Class on the lightbox while the footer keeps its height and hides its contents */
export const CLASS_FOOTER_RESERVE = "manga-reader-footer-reserve";
/** Class on the lightbox while the footer floats over the picture area */
export const CLASS_FOOTER_OVERLAY = "manga-reader-footer-overlay";
/** Class on the lightbox while the footer is not shown at all */
export const CLASS_FOOTER_HIDDEN = "manga-reader-footer-hidden";
/** Class on the lightbox while the header is hidden until revealed */
export const CLASS_HEADER_OFF = "manga-reader-header-off";
/** Class on the lightbox while the footer is hidden until revealed */
export const CLASS_FOOTER_OFF = "manga-reader-footer-off";
/** Class on the lightbox while Stash's page arrows are hidden */
export const CLASS_ARROWS_HIDDEN = "manga-reader-arrows-hidden";

const MODE_CLASSES = [
  CLASS_HEADER_RESERVE,
  CLASS_HEADER_OVERLAY,
  CLASS_FOOTER_RESERVE,
  CLASS_FOOTER_OVERLAY,
  CLASS_FOOTER_HIDDEN,
];
const ALL_CLASSES = [
  ...MODE_CLASSES,
  CLASS_HEADER_OFF,
  CLASS_FOOTER_OFF,
  CLASS_ARROWS_HIDDEN,
];

/** How long the pointer must leave a hover bar before it goes away */
export const CHROME_HOVER_HIDE_MS = 180;
/** How long a touch-revealed bar stays up with nothing touching it */
export const CHROME_TOUCH_IDLE_MS = 3000;
/**
 * How near the top edge the pointer has to get before an overlapping header
 * comes out. The whole header keeps it there once it is up; this only decides
 * where the gesture starts, so the top of a page is not one huge trigger.
 */
export const CHROME_HOVER_EDGE_PX = 32;

interface ChromeVisibility {
  lightbox: Element;
  headerMode: MangaReaderHeaderMode;
  footerMode: MangaReaderFooterMode;
  headerShown: boolean;
  footerShown: boolean;
  overHeader: boolean;
  overFooter: boolean;
  menuOpen: boolean;
  suppressClick: boolean;
  lastPointerType: "mouse" | "touch" | null;
  hideTimer: number | null;
  idleTimer: number | null;
  cleanups: (() => void)[];
}

let state: ChromeVisibility | null = null;

function isHoverMode(
  mode: MangaReaderHeaderMode | MangaReaderFooterMode
): boolean {
  return mode === "reserve" || mode === "overlay";
}

function headerOf(lightbox: Element): HTMLElement | null {
  return lightbox.querySelector("." + CLASS_CHROME);
}

function footerOf(lightbox: Element): HTMLElement | null {
  return lightbox.querySelector(".Lightbox-footer");
}

function progressOf(lightbox: Element): HTMLElement | null {
  return lightbox.querySelector("." + CLASS_BAR);
}

function rectOf(element: HTMLElement | null): DOMRect | null {
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 ? rect : null;
}

function inRect(rect: DOMRect | null, x: number, y: number): boolean {
  return (
    rect !== null &&
    x >= rect.left &&
    x <= rect.right &&
    y >= rect.top &&
    y <= rect.bottom
  );
}

function inHeaderTrigger(
  mode: MangaReaderHeaderMode,
  rect: DOMRect | null,
  x: number,
  y: number
): boolean {
  if (!rect) return false;
  if (mode === "reserve") return inRect(rect, x, y);
  const bottom = Math.min(rect.bottom, rect.top + CHROME_HOVER_EDGE_PX);
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= bottom;
}

function anyHoverShown(s: ChromeVisibility): boolean {
  return (
    (isHoverMode(s.headerMode) && s.headerShown) ||
    (isHoverMode(s.footerMode) && s.footerShown)
  );
}

function showHeader(s: ChromeVisibility): void {
  if (!isHoverMode(s.headerMode) || s.headerShown) return;
  s.headerShown = true;
  s.lightbox.classList.remove(CLASS_HEADER_OFF);
}

function hideHeader(s: ChromeVisibility): void {
  if (!isHoverMode(s.headerMode) || !s.headerShown || s.menuOpen) return;
  s.headerShown = false;
  s.lightbox.classList.add(CLASS_HEADER_OFF);
}

function showFooter(s: ChromeVisibility): void {
  if (!isHoverMode(s.footerMode) || s.footerShown) return;
  s.footerShown = true;
  s.lightbox.classList.remove(CLASS_FOOTER_OFF);
}

function hideFooter(s: ChromeVisibility): void {
  if (!isHoverMode(s.footerMode) || !s.footerShown) return;
  s.footerShown = false;
  s.lightbox.classList.add(CLASS_FOOTER_OFF);
}

function hideHoverBars(s: ChromeVisibility): void {
  hideHeader(s);
  hideFooter(s);
  clearTimer(s, "hideTimer");
  clearTimer(s, "idleTimer");
}

function clearTimer(
  s: ChromeVisibility,
  timer: "hideTimer" | "idleTimer"
): void {
  const handle = s[timer];
  if (handle === null) return;
  window.clearTimeout(handle);
  s[timer] = null;
}

function scheduleHoverHide(s: ChromeVisibility): void {
  if (s.hideTimer !== null) return;
  s.hideTimer = window.setTimeout(() => {
    s.hideTimer = null;
    if (!s.menuOpen && !s.overHeader) hideHeader(s);
    if (!s.overFooter) hideFooter(s);
    if (!anyHoverShown(s)) clearTimer(s, "idleTimer");
  }, CHROME_HOVER_HIDE_MS);
}

function startIdleTimer(s: ChromeVisibility): void {
  clearTimer(s, "idleTimer");
  s.idleTimer = window.setTimeout(() => {
    s.idleTimer = null;
    if (s.menuOpen) {
      startIdleTimer(s);
      return;
    }
    hideHoverBars(s);
  }, CHROME_TOUCH_IDLE_MS);
}

function resumeHideTimer(
  s: ChromeVisibility,
  needsKnownPointer: boolean
): void {
  if (!anyHoverShown(s)) return;
  if (s.lastPointerType === "touch") startIdleTimer(s);
  else if (!needsKnownPointer || s.lastPointerType === "mouse") {
    scheduleHoverHide(s);
  }
}

function resetTimersForModes(s: ChromeVisibility): void {
  clearTimer(s, "hideTimer");
  clearTimer(s, "idleTimer");
  resumeHideTimer(s, true);
}

function syncClasses(s: ChromeVisibility): void {
  const classes = s.lightbox.classList;
  classes.remove(...MODE_CLASSES);
  if (s.headerMode === "reserve") classes.add(CLASS_HEADER_RESERVE);
  else if (s.headerMode === "overlay") classes.add(CLASS_HEADER_OVERLAY);
  if (s.footerMode === "reserve") classes.add(CLASS_FOOTER_RESERVE);
  else if (s.footerMode === "overlay") classes.add(CLASS_FOOTER_OVERLAY);
  else if (s.footerMode === "hidden") classes.add(CLASS_FOOTER_HIDDEN);
  classes.toggle(CLASS_HEADER_OFF, isHoverMode(s.headerMode) && !s.headerShown);
  classes.toggle(CLASS_FOOTER_OFF, isHoverMode(s.footerMode) && !s.footerShown);
}

function onPointerMove(s: ChromeVisibility, event: PointerEvent): void {
  const type = event.pointerType;
  if (type === "touch") return;
  if (type && type !== "mouse") return;

  const hoverHeader = isHoverMode(s.headerMode);
  const hoverFooter = isHoverMode(s.footerMode);
  if (!hoverHeader && !hoverFooter) return;

  s.lastPointerType = "mouse";
  clearTimer(s, "idleTimer");

  const target = event.target as Node | null;
  const headerElement = headerOf(s.lightbox);
  const footerElement = footerOf(s.lightbox);
  const headerRect = hoverHeader ? rectOf(headerElement) : null;
  const footerRect = hoverFooter ? rectOf(footerElement) : null;
  const headerTarget = !!(
    headerElement &&
    target &&
    headerElement.contains(target)
  );
  const footerTarget = !!(
    footerElement &&
    target &&
    footerElement.contains(target)
  );
  const x = event.clientX;
  const y = event.clientY;
  const scrubbing = progressScrubbing();
  // The progress bar has the pointer priority: its area never summons either
  // bar, and one already up gets out of the way.
  const progressHit = inRect(rectOf(progressOf(s.lightbox)), x, y);
  const canSummon = !scrubbing && !progressHit;
  const headerTrigger =
    canSummon && hoverHeader && inHeaderTrigger(s.headerMode, headerRect, x, y);
  const footerTrigger = canSummon && hoverFooter && inRect(footerRect, x, y);

  if (canSummon && (headerTarget || headerTrigger)) showHeader(s);
  if (progressHit) {
    hideHeader(s);
    hideFooter(s);
  }
  if (canSummon && (footerTarget || footerTrigger)) showFooter(s);

  s.overHeader =
    canSummon &&
    (headerTarget ||
      (hoverHeader && s.headerShown && inRect(headerRect, x, y)));
  s.overFooter =
    canSummon &&
    (footerTarget ||
      (hoverFooter && s.footerShown && inRect(footerRect, x, y)));

  if (anyHoverShown(s)) scheduleHoverHide(s);
}

function onPointerLeave(s: ChromeVisibility, event: PointerEvent): void {
  if (event.pointerType === "touch") return;
  s.lastPointerType = "mouse";
  s.overHeader = false;
  s.overFooter = false;
  if (anyHoverShown(s)) scheduleHoverHide(s);
}

function onPointerDown(s: ChromeVisibility, event: PointerEvent): void {
  s.suppressClick = false;
  const touch = event.pointerType === "touch" || event.pointerType === "pen";
  s.lastPointerType = touch ? "touch" : "mouse";
  if (touch) {
    if (s.idleTimer !== null) startIdleTimer(s);
  } else {
    clearTimer(s, "idleTimer");
  }
}

function clickReveals(
  s: ChromeVisibility,
  target: Node,
  hover: boolean,
  shown: boolean,
  element: () => HTMLElement | null,
  show: () => void
): boolean {
  if (!hover || shown) return false;
  const node = element();
  if (!node?.contains(target)) return false;
  show();
  startIdleTimer(s);
  return true;
}

function onClick(s: ChromeVisibility, event: Event): void {
  const target = event.target as Node | null;
  if (!target) return;

  if (
    clickReveals(
      s,
      target,
      isHoverMode(s.headerMode),
      s.headerShown,
      () => headerOf(s.lightbox),
      () => showHeader(s)
    )
  ) {
    event.stopPropagation();
    return;
  }

  if (
    clickReveals(
      s,
      target,
      isHoverMode(s.footerMode),
      s.footerShown,
      () => footerOf(s.lightbox),
      () => showFooter(s)
    )
  ) {
    event.stopPropagation();
  }
}

function onCaptureClick(s: ChromeVisibility, event: Event): void {
  if (!s.suppressClick) return;
  s.suppressClick = false;
  event.preventDefault();
  event.stopPropagation();
}

function attach(s: ChromeVisibility): void {
  const move = (event: Event) => onPointerMove(s, event as PointerEvent);
  const leave = (event: Event) => onPointerLeave(s, event as PointerEvent);
  const down = (event: Event) => onPointerDown(s, event as PointerEvent);
  const click = (event: Event) => onClick(s, event);
  const captureClick = (event: Event) => onCaptureClick(s, event);
  const listeners: [string, (event: Event) => void, boolean][] = [
    ["pointermove", move, false],
    ["pointerleave", leave, false],
    ["pointerdown", down, false],
    ["click", captureClick, true],
    ["click", click, false],
  ];

  for (const [type, handler, capture] of listeners) {
    s.lightbox.addEventListener(type, handler, capture);
  }
  s.cleanups = listeners.map(([type, handler, capture]) => () => {
    s.lightbox.removeEventListener(type, handler, capture);
  });
}

function disposeState(s: ChromeVisibility): void {
  clearTimer(s, "hideTimer");
  clearTimer(s, "idleTimer");
  for (const cleanup of s.cleanups) cleanup();
  s.lightbox.classList.remove(...ALL_CLASSES);
}

/**
 * Applies the header and footer modes to a lightbox, installing the hover and
 * touch listeners the first time it is called for that lightbox.
 *
 * @param lightbox - The lightbox the modes belong to
 * @param headerMode - How the reader's header behaves
 * @param footerMode - How Stash's footer behaves
 * @returns Whether the modes changed anything that affects page geometry
 */
export function applyChromeModes(
  lightbox: Element,
  headerMode: MangaReaderHeaderMode,
  footerMode: MangaReaderFooterMode
): boolean {
  if (!state || state.lightbox !== lightbox) {
    if (state) disposeState(state);
    const created: ChromeVisibility = {
      lightbox,
      headerMode,
      footerMode,
      headerShown: headerMode === "always",
      footerShown: footerMode === "always",
      overHeader: false,
      overFooter: false,
      menuOpen: false,
      suppressClick: false,
      lastPointerType: null,
      hideTimer: null,
      idleTimer: null,
      cleanups: [],
    };
    state = created;
    attach(created);
    syncClasses(created);
    return true;
  }

  const s = state;
  const changed = s.headerMode !== headerMode || s.footerMode !== footerMode;
  if (!changed) return false;

  s.headerMode = headerMode;
  s.footerMode = footerMode;

  if (headerMode === "always") s.headerShown = true;
  if (footerMode === "always") s.footerShown = true;
  else if (footerMode === "hidden") s.footerShown = false;

  syncClasses(s);
  resetTimersForModes(s);
  return true;
}

/**
 * Records whether one of the header's menus is open, which pins the header up
 * while the reader is using it.
 *
 * @param lightbox - The lightbox whose menu changed
 * @param open - Whether a menu is open
 */
export function setChromeMenuOpen(lightbox: Element, open: boolean): void {
  const s = state;
  if (!s || s.lightbox !== lightbox || s.menuOpen === open) return;
  s.menuOpen = open;
  clearTimer(s, "hideTimer");

  if (open) {
    clearTimer(s, "idleTimer");
    if (isHoverMode(s.headerMode)) showHeader(s);
    return;
  }

  resumeHideTimer(s, false);
}

/**
 * Handles a tap on the picture area. A tap in a hidden bar's hot zone brings
 * that bar out. A tap anywhere else while a hover bar is up puts it away without
 * performing the page's own action. Returns whether the tap was consumed.
 *
 * @param lightbox - The lightbox the tap landed in
 * @param x - Tap position in client pixels
 * @param y - Tap position in client pixels
 * @returns Whether the tap belonged to the chrome
 */
export function tapChrome(lightbox: Element, x: number, y: number): boolean {
  const s = state;
  if (!s || s.lightbox !== lightbox) return false;

  const hoverHeader = isHoverMode(s.headerMode);
  const hoverFooter = isHoverMode(s.footerMode);
  if (!hoverHeader && !hoverFooter) return false;

  // A menu closes on the click that follows a tap, and that click must not also
  // reach the page. Keep the bars up; the menu's own outside-click handles it.
  if (s.menuOpen) return true;

  const hiddenHeader = hoverHeader && !s.headerShown;
  const hiddenFooter = hoverFooter && !s.footerShown;
  if (hiddenHeader || hiddenFooter) {
    const progressHit = inRect(rectOf(progressOf(s.lightbox)), x, y);
    let revealed = false;
    if (
      hiddenHeader &&
      !progressHit &&
      inRect(rectOf(headerOf(s.lightbox)), x, y)
    ) {
      showHeader(s);
      revealed = true;
    }
    if (
      hiddenFooter &&
      !progressHit &&
      inRect(rectOf(footerOf(s.lightbox)), x, y)
    ) {
      showFooter(s);
      revealed = true;
    }
    if (revealed) {
      // The click that follows this tap would land on the newly visible bar
      // (a footer link, a header button) and activate it. Consume that click.
      s.suppressClick = true;
      startIdleTimer(s);
      return true;
    }
  }

  if (anyHoverShown(s)) {
    hideHoverBars(s);
    return true;
  }
  return false;
}

/**
 * Removes the listeners, timers and classes this module applied to a lightbox.
 *
 * @param lightbox - The lightbox being released, or null for whichever is active
 */
export function removeChromeModes(lightbox: Element | null): void {
  if (!state) return;
  if (lightbox && state.lightbox !== lightbox) return;
  disposeState(state);
  state = null;
}
