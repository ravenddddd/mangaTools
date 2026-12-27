/**
 * Zoom and pan for the pages this plugin draws.
 *
 * Stash's zoom acts on the image inside its carousel — the carousel this half hides,
 * and whose images it replaces with its own. So the gesture that means "look closer"
 * in Stash's lightbox meant nothing here, and this is what brings it back: the same
 * wheel, the same drag, and the same numbers Stash uses for both.
 *
 * **What is zoomed is a screen, not a page.** Stash's unit is one image; this half's
 * is one screenful, which in a two-page view is two of them. A pair zooms together,
 * because that is what a reader looking closer at a spread means.
 *
 * **The pan stops when the pages have just left the picture area.** `clampPan`
 * lets the pages move far enough for their top or bottom edge to reach the opposite
 * edge of the box, but no further. The bounds are applied when the view is drawn,
 * so every way of moving it gets the same limit.
 *
 * **What keeps the pages off the header is the clip, not arithmetic.** Stash's own
 * slides are painted with containment, so a zoomed image is cut off at the edge of
 * the picture area rather than scaled over the controls. See the `overflow` rule in
 * reader.css: the same box, the same cut.
 *
 * Pure: no DOM, no state, and every function is a function of its arguments, so the
 * arithmetic — which is the part that can be wrong in a way nothing else notices — is
 * tested by calling it, and the wiring in reader-render.ts is left with applying it.
 *
 * @packageDocumentation
 */

/** Where the pages are drawn: the fitted size, moved, and nothing else */
export interface MangaReaderView {
  /** 1 is the size the pages are fitted at, which is how they are drawn to begin with */
  zoom: number;
  /** How far the pages have been moved from the middle, in pixels */
  x: number;
  /** How far the pages have been moved vertically from the middle, in pixels */
  y: number;
}

/** Extra travel past the edge, so subpixel rounding cannot leave a sliver visible */
const PAN_SAFETY_PX = 1;

/** The floor Stash puts under its own zoom */
export const VIEW_MIN_ZOOM = 0.1;
/**
 * The ceiling this plugin puts under its own.
 *
 * Stash has none. Past a point — a two-page screen at eight times the fit is a
 * quarter of one page — more is not reading, it is a blur with no way back, and the
 * wheel that got there zooms out again only by the same slow steps.
 */
export const VIEW_MAX_ZOOM = 8;
/** How much one wheel notch changes the zoom — Stash's own step, measured off its source */
export const VIEW_STEP = 1.1;
/** How far one wheel notch scrolls the pages when the wheel is shifted — Stash's own */
export const VIEW_PAN_STEP = 75;

/**
 * How close to the fitted size counts as being the fitted size.
 *
 * Stash's own epsilon, and it is worth its own name: without it a wheel that goes
 * out and comes back leaves the pages a fraction of a percent off, and the header
 * offers to reset a zoom nobody can see.
 */
export const VIEW_SNAP = 0.015;

/**
 * Clamp to the zoom range and snap to 1 when returning near the fit
 *
 * @param from - The zoom before the change
 * @param wanted - The zoom the change asks for
 * @param snapFromFit - Whether to snap near the fit even when starting from the fitted size
 * @returns The clamped zoom, snapped to 1 near the fit
 */
export function settledZoom(
  from: number,
  wanted: number,
  snapFromFit = false
): number {
  const bounded = clamp(wanted, VIEW_MIN_ZOOM, VIEW_MAX_ZOOM);
  // Snap when returning to the fit, so the first tiny fine-delta scroll works.
  const snappable = snapFromFit || from !== 1;
  return snappable && Math.abs(bounded - 1) < VIEW_SNAP ? 1 : bounded;
}

/**
 * How long a press may last and still be the click that turns a page.
 *
 * Stash's own 200 ms, and it is half of what tells a click from a drag there: the
 * other half is that the pointer never moved. Without it a reader who pressed,
 * thought better of it and released would turn a page they never asked for.
 */
export const VIEW_CLICK_MS = 200;

/**
 * The fitted view: what a screen is drawn at, and what a zoom is reset to.
 *
 * @returns The view at zoom 1, centred
 */
export function fitView(): MangaReaderView {
  return { zoom: 1, x: 0, y: 0 };
}

/**
 * The same zoom, centred again.
 *
 * What a turn does: Stash resets the *position* on every image change and only
 * resets the zoom if its own `resetZoomOnNav` says so, which it does not by default.
 * Reading small print at 3x and turning the page keeps the 3x.
 *
 * @param view - The view whose zoom is kept and whose position is reset
 * @returns The view with the same zoom, centred
 */
export function centred(view: MangaReaderView): MangaReaderView {
  return { zoom: view.zoom, x: 0, y: 0 };
}

/**
 * Whether the pages are at the fitted size, which is when there is nothing to reset
 *
 * @param view - The view to test
 * @returns true when the zoom differs from the fitted size
 */
export function isZoomed(view: MangaReaderView): boolean {
  return view.zoom !== 1;
}

/**
 * One step closer, or further away.
 *
 * Bounded at both ends, and snapped to 1 near it — see VIEW_SNAP. The pan is not
 * touched here: where the pages are looking is a place in the picture, and changing
 * the scale does not move the middle of it.
 *
 * @param view - The view to zoom
 * @param factor - The multiplier applied to the current zoom
 * @returns The view with the zoom scaled and settled, pan untouched
 */
export function zoomed(view: MangaReaderView, factor: number): MangaReaderView {
  return { ...view, zoom: settledZoom(view.zoom, view.zoom * factor) };
}

/**
 * The pages moved by a pointer's worth of pixels. Not clamped here; see clampPan.
 *
 * @param view - The view to move
 * @param dx - Horizontal movement in pixels
 * @param dy - Vertical movement in pixels
 * @returns The view moved by the given offsets
 */
export function panned(
  view: MangaReaderView,
  dx: number,
  dy: number
): MangaReaderView {
  return { zoom: view.zoom, x: view.x + dx, y: view.y + dy };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

/**
 * Clamps a view's pan so the pages stop once they have just left the picture area.
 *
 * The transform is applied about the container's middle. At zoom `z` the scaled
 * content spans `contentSize * z`; moving its top edge to the bottom of the box needs
 * `(size + contentSize * z) / 2` of travel, which is `size * (1 + z) / 2` when the
 * content fills the picture area. One extra pixel keeps subpixel rounding from
 * leaving a sliver visible. A zero-sized box (before layout, or in a DOM test
 * without one) leaves the view alone.
 *
 * @param view - The view to bound
 * @param width - Picture area width, in pixels
 * @param height - Picture area height, in pixels
 * @param contentWidth - Content width before transform, in pixels
 * @param contentHeight - Content height before transform, in pixels
 * @returns The view with its pan within the picture area
 */
export function clampPan(
  view: MangaReaderView,
  width: number,
  height: number,
  contentWidth = width,
  contentHeight = height
): MangaReaderView {
  if (!(width > 0) || !(height > 0)) return view;

  const boundX = (width + contentWidth * view.zoom) / 2 + PAN_SAFETY_PX;
  const boundY = (height + contentHeight * view.zoom) / 2 + PAN_SAFETY_PX;
  const x = clamp(view.x, -boundX, boundX);
  const y = clamp(view.y, -boundY, boundY);
  if (x === view.x && y === view.y) return view;
  return { zoom: view.zoom, x, y };
}

/**
 * The same view at another zoom, with one point of the pages left where it was.
 *
 * What a pinch means, and why it is not `zoomed`: it is about a *place* — the point
 * between the fingers — and a zoom about the middle would throw that place away.
 * The transform is `translate(x, y) scale(zoom)` about the container's middle, so a
 * local point `p` (measured from that middle, in the pages' own untransformed
 * pixels) sits at `p * zoom + x`; keeping it there while the zoom changes gives the
 * new x and y below.
 *
 * `local` is in that untransformed space, which is what the caller has to compute
 * from the screen point and the view in hand — see localPoint in reader-input.ts.
 *
 * @param view - The view before the zoom
 * @param zoom - The new zoom level
 * @param local - The point to keep fixed, in the pages' untransformed pixels from the middle
 * @returns The view at the new zoom with the local point kept fixed
 */
export function zoomedAbout(
  view: MangaReaderView,
  zoom: number,
  local: { x: number; y: number }
): MangaReaderView {
  const k = zoom - view.zoom;
  return { zoom, x: view.x - local.x * k, y: view.y - local.y * k };
}
