/**
 * What this plugin reads off a page: the gallery out of the path.
 *
 * Ported from a block of `tests/reader/01-pairing.js`. The rest of
 * `stash-lightbox.ts` is the markup assumptions, which need a real DOM and stay
 * with the old suite.
 */
import { describe, expect, it } from "vitest";
import { isScenePath } from "../../src/core/location";
import { galleryIdFromPath } from "../../src/features/lightbox/stash/stash-lightbox";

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

describe("the scene page path", () => {
  it("is a scene detail page", () => {
    expect(isScenePath("/scenes/7")).toBe(true);
    expect(isScenePath("/scenes/7/")).toBe(true);
    expect(isScenePath("/scenes")).toBe(false);
    expect(isScenePath("/images")).toBe(false);
    expect(isScenePath("/scenes/7/markers")).toBe(false);
  });
});
