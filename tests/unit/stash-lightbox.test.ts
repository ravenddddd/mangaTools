/**
 * What this plugin reads off a page: the lightbox's counter as a position, and
 * the gallery out of the path.
 *
 * Ported from two blocks of `tests/reader/01-pairing.js`. Both are pure reads —
 * the rest of `stash-lightbox.ts` is the markup assumptions, which need a real
 * DOM and stay with the old suite.
 */
import { describe, expect, it } from "vitest";
import {
  galleryIdFromPath,
  parseIndicator,
} from "../../src/features/lightbox/stash/stash-lightbox";

describe("the lightbox header is read as a position", () => {
  it("reads `n / total`", () => {
    expect(parseIndicator("3 / 12")).toStrictEqual({ current: 3, total: 12 });
    expect(
      parseIndicator(" 1 / 2 "),
      "whitespace is not part of the number"
    ).toStrictEqual({ current: 1, total: 2 });
  });

  it("is null when there is no usable position to read", () => {
    expect(parseIndicator("")).toBeNull();
    expect(parseIndicator("Chapter 3")).toBeNull();
    expect(parseIndicator("0 / 12")).toBeNull();
    expect(parseIndicator("13 / 12")).toBeNull();
  });
});

describe("the gallery is read out of the path", () => {
  it("names the gallery a gallery page is on", () => {
    expect(galleryIdFromPath("/galleries/7")).toBe("7");
    expect(galleryIdFromPath("/galleries/7/images")).toBe("7");
    expect(galleryIdFromPath("/galleries")).toBeNull();
    expect(galleryIdFromPath("/scenes/7")).toBeNull();
    expect(
      galleryIdFromPath("/images/7"),
      "an image's own page has no gallery to pair"
    ).toBeNull();
  });
});
