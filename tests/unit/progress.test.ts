/**
 * The progress bar's arithmetic, called on its own.
 *
 * Ported from the arithmetic block of `tests/reader/11-wheel.js`. The snapping
 * is the whole feel of the thing and the least visible in a DOM test: a page is
 * a mark, and the marks span the whole track — the first at 0 and the last at 1.
 */
import { describe, expect, it } from "vitest";
import { setLocale } from "../../src/i18n";
import {
  fractionOfPage,
  pageAtFraction,
  progressNodes,
  verticalBarShift,
} from "../../src/features/lightbox/chrome/progress";

describe("where a page sits, and which page a point asks for", () => {
  it("spans the track with the marks", () => {
    expect(fractionOfPage(0, 40)).toBe(0);
    expect(fractionOfPage(3, 40)).toBe(3 / 39);
    expect(
      fractionOfPage(39, 40),
      "the last page is the end of the bar, not a mark short of it"
    ).toBe(1);
    expect(fractionOfPage(999, 40)).toBe(1);
  });

  it("snaps to the nearer mark", () => {
    // Eight pages, so the marks are 0, 1/7 … 1 and the boundary is halfway
    // between two of them: 3.4 in page terms lands on 3, 3.5 on 4.
    expect(pageAtFraction(3.4 / 7, 8)).toBe(3);
    expect(pageAtFraction(3.5 / 7, 8)).toBe(4);
    expect(pageAtFraction(3.6 / 7, 8)).toBe(4);
    expect(
      pageAtFraction(1, 8),
      "the far end is the last page, not one past it"
    ).toBe(7);
    expect(pageAtFraction(-0.5, 8)).toBe(0);
    expect(pageAtFraction(0.99, 8)).toBe(7);
  });

  it("has nothing to say about a one-page gallery", () => {
    expect(fractionOfPage(0, 1)).toBe(0);
    expect(pageAtFraction(0.7, 1)).toBe(0);
  });
});

describe("where the vertical bar sits", () => {
  it("moves beside a height-capped page", () => {
    expect(verticalBarShift(1440, 781, 36)).toBe(293.5);
  });

  it("stays at the stylesheet edge when the page fills the width", () => {
    expect(verticalBarShift(1000, 928, 36)).toBe(0);
  });

  it("clamps when a zoomed page is wider than the picture area", () => {
    expect(verticalBarShift(1440, 1562, 36)).toBe(0);
  });
});

describe("the chapters as ticks", () => {
  it("puts one where each begins, and two on one page are one tick", () => {
    expect(
      progressNodes(
        [
          { title: "開幕", at: 0, to: 1, pages: [] },
          { title: "中盤", at: 4, to: 5, pages: [] },
          { title: "同名", at: 4, to: 4, pages: [] },
          { title: "越界", at: 99, to: 99, pages: [] },
        ],
        20
      )
    ).toStrictEqual([
      { name: "開幕", at: 0, fraction: 0 },
      { name: "中盤", at: 4, fraction: 4 / 19 },
    ]);
  });

  it("names an unnamed chapter in the interface's own words", () => {
    setLocale("zh-CN");
    expect(
      progressNodes([{ title: "", at: 2, to: 3, pages: [] }], 20)
    ).toStrictEqual([{ name: "第 1 章", at: 2, fraction: 2 / 19 }]);
    setLocale("en-GB");
    expect(
      progressNodes([{ title: "", at: 2, to: 3, pages: [] }], 20),
      "the same number in a different place in English"
    ).toStrictEqual([{ name: "Chapter 1", at: 2, fraction: 2 / 19 }]);
  });
});
