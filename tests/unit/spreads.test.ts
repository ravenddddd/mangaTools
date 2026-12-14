/**
 * The pairing rules: which pages form a spread, where a screen starts, and how
 * far a turn moves.
 *
 * Ported from `tests/reader/01-pairing.js`. Pure functions, called directly —
 * this is the part of the reader that can be wrong in a way no DOM test would
 * notice, which is why it was lifted into its own file in the first place.
 */
import { describe, expect, it } from "vitest";
import {
  isWideSpreadPage,
  layout,
  screenAt,
  stepsToAdjacent,
  type MangaReaderPage,
  type MangaReaderScreen,
} from "../../src/features/lightbox/layout/spreads";

const page = (id: string, width = 1000, height = 1500): MangaReaderPage => ({
  id,
  width,
  height,
});

/** A page that spans two of them */
const wide = (id: string) => page(id, 2000, 1500);

const pagesOf = (...ids: string[]) => ids.map((id) => page(String(id)));

/** A layout as the ids on each screen, joined — `["a", "b+c"]` */
const shape = (screens: MangaReaderScreen[]) =>
  screens.map((screen) => screen.pages.map((p) => p.id).join("+"));

describe("what counts as a spread", () => {
  it("is the page's shape, strictly wider than tall", () => {
    expect(isWideSpreadPage(page("tall"))).toBe(false);
    expect(isWideSpreadPage(wide("w"))).toBe(true);
    expect(
      isWideSpreadPage(page("square", 1000, 1000)),
      "the ratio is strictly greater than one"
    ).toBe(false);
    expect(
      isWideSpreadPage(page("unknown", 0, 0)),
      "a page with no size reported is not evidence of a spread"
    ).toBe(false);
  });
});

describe("the cover, and the pairs that follow it", () => {
  it("stands the cover alone and pairs the rest", () => {
    expect(layout([])).toStrictEqual([]);
    expect(shape(layout(pagesOf("a")))).toStrictEqual(["a"]);
    expect(shape(layout(pagesOf("a", "b", "c", "d", "e")))).toStrictEqual([
      "a",
      "b+c",
      "d+e",
    ]);
  });

  it("leaves the odd page last when there is no cover to respect", () => {
    expect(
      shape(layout(pagesOf("a", "b", "c", "d", "e"), { coverAlone: false }))
    ).toStrictEqual(["a+b", "c+d", "e"]);
  });

  it("strands one more page with an offset, which puts pairs back", () => {
    expect(
      shape(
        layout(pagesOf("a", "b", "c", "d", "e"), {
          coverAlone: true,
          offset: 1,
        })
      ),
      "the offset is what fixes a wrongly-grouped gallery"
    ).toStrictEqual(["a", "b", "c+d", "e"]);
  });

  it("does not mutate the page list it was given", () => {
    // The list is a fetched answer kept for the rest of the session.
    const pages = pagesOf("a", "b");
    const before = JSON.stringify(pages);
    layout(pages);
    expect(JSON.stringify(pages)).toBe(before);
  });

  it("gives a spread a screen of its own, and carries on after it", () => {
    expect(
      shape(
        layout([page("a"), page("b"), wide("w"), page("c"), page("d")], {
          coverAlone: false,
        })
      )
    ).toStrictEqual(["a+b", "w", "c+d"]);

    expect(
      shape(
        layout([page("a"), wide("w"), page("b"), page("c")], {
          coverAlone: false,
        })
      ),
      "a page whose neighbour is a spread stands alone"
    ).toStrictEqual(["a", "w", "b+c"]);

    expect(
      shape(
        layout([page("a"), page("b"), wide("w"), page("c")], {
          coverAlone: false,
          detectSpreads: false,
        })
      ),
      "with detection off a wide page is just a page"
    ).toStrictEqual(["a+b", "w+c"]);

    expect(
      shape(layout([wide("x"), wide("y")], { coverAlone: false })),
      "two spreads in a row are two screens"
    ).toStrictEqual(["x", "y"]);
  });
});

describe("where a screen starts, and how far to move", () => {
  const screens = layout(pagesOf("a", "b", "c", "d", "e"));

  it("finds the screen holding a page, or says there is none", () => {
    screens.forEach((screen, at) => {
      screen.pages.forEach((_page, offset) => {
        expect(screenAt(screens, screen.start + offset)).toBe(at);
      });
    });
    expect(
      screens.flatMap((screen) => screen.pages.map((p) => p.id)),
      "every page is on exactly one screen, in order"
    ).toStrictEqual(["a", "b", "c", "d", "e"]);
    expect(screenAt(screens, 99)).toBe(-1);
    expect(screenAt([], 0)).toBe(-1);
  });

  it("counts the pages between two places in the book", () => {
    expect(stepsToAdjacent(screens, 0, 1)).toBe(1);
    expect(
      stepsToAdjacent(screens, 1, 1),
      "forward from the first page of a pair skips both its pages"
    ).toBe(2);
    expect(
      stepsToAdjacent(screens, 2, 1),
      "and from the second page of one only moves on by that one"
    ).toBe(1);
    expect(stepsToAdjacent(screens, 0, -1)).toBe(0);
    expect(stepsToAdjacent(screens, 4, 1)).toBe(0);
    expect(
      stepsToAdjacent(screens, 4, -1),
      "backwards lands on the first page of the screen behind"
    ).toBe(-3);
  });
});
