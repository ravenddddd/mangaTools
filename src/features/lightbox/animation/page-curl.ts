/*!
 * Page-turn sheet and layout model adapted from StPageFlip 2.0.7 (MIT).
 * Validation and orchestration for the canvas renderers in page-curl-canvas.
 * Copyright (c) 2020 Nodlik, https://github.com/Nodlik/StPageFlip
 *
 * MIT License
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

/**
 * Page-turn book validation and orchestration over the canvas curl renderers.
 *
 * @packageDocumentation
 */

import {
  BOX_TOLERANCE,
  boxSizesClose,
  boxesShareSlot,
  type CanvasCurlHandle,
  type CanvasCurlInput,
  type CurlBox,
  type CurlPages,
  isFiniteBox,
  MAX_GAP,
  playCanvasCurl,
  playCanvasSingleCurl,
  releaseCurlResources,
} from "./page-curl-canvas";

export { releaseCurlResources as releasePageCurlResources };

/** Physical direction a leaf turns. */
export type FlipDirection = "forward" | "back";
/** Horizontal reading direction of the book. */
export type ReadingDirection = "ltr" | "rtl";
/** Alias of the box geometry used by the curl renderer. */
export type PageBox = CurlBox;
/** Alias of the page set used by the curl renderer. */
export type FlipPages = CurlPages;
/** Alias of the canvas curl handle. */
export type PageCurlHandle = CanvasCurlHandle;

/** Validated book shape for one page turn. */
export interface FlipBook {
  /** Whether a spread or a single page is on each screen */
  mode: "double" | "single";
  /** Physical direction the leaf turns */
  direction: FlipDirection;
}

const MIN_BOOK_HEIGHT_PX = 80;

/**
 * Maps a logical page turn to the physical leaf direction.
 *
 * @param forward - Whether the turn moves to the next logical screen
 * @param reading - Horizontal reading direction of the book
 * @returns The physical leaf direction for the turn
 */
export function physicalDirection(
  forward: boolean,
  reading: ReadingDirection
): FlipDirection {
  return forward === (reading === "ltr") ? "forward" : "back";
}

/**
 * Validates previous and next page boxes into a book shape.
 *
 * @param params - Previous and next page boxes, reading direction and turn direction
 * @returns The book shape, or null when the boxes do not form one
 */
export function buildBook(params: {
  previous: PageBox[];
  next: PageBox[];
  reading: ReadingDirection;
  forward: boolean;
}): FlipBook | null {
  const { previous, next, reading, forward } = params;
  if (!previous || !next || previous.length !== next.length) return null;
  if (next.length !== 1 && next.length !== 2) return null;
  if (!next.every(isFiniteBox) || !previous.every(isFiniteBox)) return null;
  const direction = physicalDirection(forward, reading);

  if (next.length === 1) {
    const [oldBox] = previous;
    const [pageBox] = next;
    if (!boxSizesClose(oldBox, pageBox)) return null;
    if (!boxesShareSlot(oldBox, pageBox)) return null;
    if (Math.min(oldBox.h, pageBox.h) < MIN_BOOK_HEIGHT_PX) return null;
    return { mode: "single", direction };
  }

  const [oldLeft, oldRight] = previous;
  const [leftBox, rightBox] = next;
  if (oldLeft.x > oldRight.x || leftBox.x > rightBox.x) return null;
  if (
    Math.abs(leftBox.y - rightBox.y) > BOX_TOLERANCE ||
    Math.abs(oldLeft.y - oldRight.y) > BOX_TOLERANCE ||
    Math.abs(oldLeft.y - leftBox.y) > BOX_TOLERANCE ||
    Math.abs(oldRight.y - rightBox.y) > BOX_TOLERANCE
  ) {
    return null;
  }
  const boxes = [oldLeft, oldRight, leftBox, rightBox];
  if (!boxes.every((box) => boxSizesClose(oldLeft, box))) return null;
  const gap = rightBox.x - (leftBox.x + leftBox.w);
  const oldGap = oldRight.x - (oldLeft.x + oldLeft.w);
  if (
    !Number.isFinite(gap) ||
    gap < -BOX_TOLERANCE ||
    gap > MAX_GAP ||
    !Number.isFinite(oldGap) ||
    oldGap < -BOX_TOLERANCE ||
    oldGap > MAX_GAP
  ) {
    return null;
  }
  if (Math.max(leftBox.h, rightBox.h) < MIN_BOOK_HEIGHT_PX) return null;
  return { mode: "double", direction };
}

/** Options for preparing and playing a page turn. */
export type PageCurlOptions = Omit<CanvasCurlInput, "leafFromRight"> & {
  /** Horizontal reading direction of the book */
  reading: ReadingDirection;
  /** Whether the turn moves to the next logical screen */
  forward: boolean;
};

function prepareBook(options: PageCurlOptions): FlipBook | null {
  const { host, width, height, reading, forward, previous, next } = options;
  if (width <= 0 || height <= 0 || !host.isConnected) return null;
  if (
    !previous ||
    !next ||
    previous.boxes.length !== previous.pages.length ||
    next.boxes.length !== next.pages.length
  ) {
    return null;
  }
  const book = buildBook({
    previous: previous.boxes,
    next: next.boxes,
    reading,
    forward,
  });
  if (!book) return null;
  const inside = (box: PageBox): boolean =>
    box.x >= -BOX_TOLERANCE &&
    box.y >= -BOX_TOLERANCE &&
    box.x + box.w <= width + BOX_TOLERANCE &&
    box.y + box.h <= height + BOX_TOLERANCE;
  if (!previous.boxes.every(inside) || !next.boxes.every(inside)) return null;
  return book;
}

function canvasInput(
  options: PageCurlOptions,
  leafFromRight: boolean
): CanvasCurlInput {
  const {
    host,
    overlayHost,
    container,
    width,
    height,
    baseTransform,
    transformOrigin,
    resolveImage,
    previous,
    next,
    duration,
  } = options;
  return {
    host,
    overlayHost,
    container,
    width,
    height,
    baseTransform,
    transformOrigin,
    resolveImage,
    previous,
    next,
    leafFromRight,
    duration,
  };
}

function playMixedCanvas(options: PageCurlOptions): PageCurlHandle | null {
  const { previous, next, reading, forward } = options;
  if (
    previous.pages.length !== previous.boxes.length ||
    next.pages.length !== next.boxes.length
  ) {
    return null;
  }
  const mixed =
    (previous.pages.length === 1 && next.pages.length === 2) ||
    (previous.pages.length === 2 && next.pages.length === 1);
  if (!mixed) return null;
  const boxes = [...previous.boxes, ...next.boxes];
  if (!boxes.every(isFiniteBox)) return null;
  return playCanvasCurl(
    canvasInput(options, physicalDirection(forward, reading) === "forward")
  );
}

/**
 * Plays the best available animation for the page turn.
 *
 * @param options - Page boxes, reading direction and turn direction for the turn
 * @returns The animation handle, or null when the turn cannot be played
 */
export function playPageCurl(options: PageCurlOptions): PageCurlHandle | null {
  const book = prepareBook(options);
  if (!book) return playMixedCanvas(options);
  const input = canvasInput(options, book.direction === "forward");
  return book.mode === "double"
    ? playCanvasCurl(input)
    : playCanvasSingleCurl(input);
}
