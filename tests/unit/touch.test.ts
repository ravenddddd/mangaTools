/**
 * What a finger's movement means.
 *
 * Ported from the decisions block of `tests/reader/20-touch.js`. Pure arithmetic,
 * and the part that can be wrong in a way no DOM test notices: how far a tap may
 * wander, how far a swipe must travel, which third a tap landed in, and how far a
 * pinch has taken the zoom.
 */
import { describe, expect, it } from "vitest";
import { VIEW_MAX_ZOOM } from "../../src/features/lightbox/layout/zoom";
import {
  pinched,
  tapZone,
  touchGesture,
} from "../../src/features/lightbox/input/touch";

describe("a finger's movement", () => {
  it("is a tap until it has travelled, or waited", () => {
    expect(
      touchGesture(3, 4, 120),
      "a thumb on glass wanders a little, and that is still a tap"
    ).toBe("tap");
    expect(
      touchGesture(0, 0, 900),
      "a finger that rested is a reader looking, not asking for the next page"
    ).toBe("none");
  });

  it("is a swipe only when it is horizontal and far enough", () => {
    expect(touchGesture(-80, 5, 300), "the page is flicked away").toBe(
      "forward"
    );
    expect(touchGesture(80, 5, 300), "…and the other way").toBe("back");
    expect(
      touchGesture(60, 55, 300),
      "a thumb travelling diagonally is nobody's page turn"
    ).toBe("none");
  });
});

describe("which third a tap landed in", () => {
  it("turns back, does nothing, or goes on", () => {
    expect(tapZone(10, 0, 900)).toBe(-1);
    expect(tapZone(450, 0, 900)).toBe(0);
    expect(tapZone(890, 0, 900)).toBe(1);
    expect(
      tapZone(450, 0, 0),
      "a box that cannot be measured is the middle: nothing is the honest answer"
    ).toBe(0);
  });
});

describe("a pinch", () => {
  it("scales the zoom with the fingers, up to the same ceiling", () => {
    expect(pinched(1, 100, 200), "doubling the distance doubles the zoom").toBe(
      2
    );
    expect(pinched(1, 100, 100), "…and not moving leaves it alone").toBe(1);
    expect(pinched(1, 100, 100000), "the ceiling the wheel has").toBe(
      VIEW_MAX_ZOOM
    );
    expect(
      pinched(1, 100, 101),
      "a pinch that comes back is the fit again"
    ).toBe(1);
  });
});
