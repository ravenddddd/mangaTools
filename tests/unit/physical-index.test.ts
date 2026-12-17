// @vitest-environment jsdom
/**
 * The count line above the images: the files' numbers, and nothing else touched.
 *
 * Ported from the count-line block of `tests/sections/10-physical-grid.js`. Stash
 * draws the line in its own render, from the query's deduplicated total, so it
 * cannot be fixed through props — one text node is rewritten, and the `<br>` and
 * the byline beside it are left where React believes they are.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  physicalIndexRange,
  physicalIndexText,
  physicalPagePlan,
  restorePhysicalIndex,
  rewritePhysicalIndex,
} from "../../src/features/physical/physical-grid";

/** Stash's line: the text, a break, and a byline after it */
function line(text = "1-4 of 4"): HTMLElement {
  document.body.innerHTML = `<div class="pagination-index-container">
      <span class="paginationIndex">${text}<br><span class="byline">byline</span></span>
    </div>`;
  return document.querySelector(".paginationIndex") as HTMLElement;
}

beforeEach(() => {
  document.body.innerHTML = "";
  restorePhysicalIndex();
});

describe("the count line", () => {
  it("is rewritten in its own text node, keeping the break and the byline", () => {
    const span = line();

    expect(rewritePhysicalIndex("1-3 of 3")).toBe(true);
    expect(span.firstChild?.nodeValue).toBe("1-3 of 3");
    expect(
      span.querySelector("br"),
      "the break React drew is still there"
    ).toBeTruthy();
    expect(span.querySelector(".byline")?.textContent).toBe("byline");
  });

  it("is put back exactly as Stash had it", () => {
    const span = line("1-9 of 9");
    rewritePhysicalIndex("1-3 of 3");
    expect(span.firstChild?.nodeValue).toBe("1-3 of 3");

    expect(restorePhysicalIndex()).toBe(true);
    expect(span.firstChild?.nodeValue, "the line's own words").toBe("1-9 of 9");
  });

  it("says nothing to a page without one", () => {
    document.body.innerHTML = "";
    expect(rewritePhysicalIndex("1-3 of 3")).toBe(false);
    expect(restorePhysicalIndex()).toBe(false);
  });

  it("does not restore one line's text into another line", () => {
    const first = line("1-9 of 9");
    rewritePhysicalIndex("1-3 of 3");
    expect(first.firstChild?.nodeValue).toBe("1-3 of 3");

    const second = line("1-3 of 3");
    expect(
      restorePhysicalIndex(),
      "the new span has not been owned by this module"
    ).toBe(false);
    expect(second.firstChild?.nodeValue).toBe("1-3 of 3");
  });
});

describe("the line after React has redrawn it", () => {
  it("keeps Stash's newer numbers instead of restoring the remembered ones", () => {
    const span = line("1-2 of 3");
    rewritePhysicalIndex("1-2 of 4");

    // React draws its own numbers on every commit, so a page turn or a filter
    // change lands here without this module being asked. Those are Stash's
    // current answer, and putting the remembered text back over them would be a
    // line about the previous page.
    span.textContent = "3-3 of 3";
    expect(
      restorePhysicalIndex(),
      "fresh numbers are not a line to restore"
    ).toBe(false);
    expect(span.textContent, "Stash's newer text stands").toBe("3-3 of 3");
  });
});

describe("the physical page plan", () => {
  it("keeps Stash's page count when the files fill it", () => {
    expect(physicalPagePlan(4, 100, 316)).toStrictEqual({
      pages: 4,
      perPage: 100,
    });
    expect(physicalPagePlan(4, 100, 511)).toStrictEqual({
      pages: 4,
      perPage: 100,
    });
  });

  it("caps the count at what the files can fill", () => {
    expect(physicalPagePlan(2, 2, 2)).toStrictEqual({
      pages: 1,
      perPage: 2,
    });
    expect(physicalPagePlan(2, 2, 3)).toStrictEqual({ pages: 2, perPage: 2 });
  });
});

describe("the line's numbers", () => {
  it("ranges with the file total in place of the image count", () => {
    expect(physicalIndexRange(1, 100, 316, 4)).toStrictEqual({
      first: 1,
      last: 100,
    });
    expect(
      physicalIndexRange(4, 100, 316, 4),
      "the last page ends at the file total"
    ).toStrictEqual({ first: 301, last: 316 });
    expect(
      physicalIndexRange(2, 2, 3, 2),
      "a page with one file left"
    ).toStrictEqual({
      first: 3,
      last: 3,
    });
    expect(
      physicalIndexRange(9, 2, 4, 4),
      "a page past the files reports the last one, which is Stash's clamp"
    ).toStrictEqual({ first: 4, last: 4 });
    expect(
      physicalIndexRange(4, 100, 511, 4),
      "the last page takes the whole remainder, even past one page size"
    ).toStrictEqual({ first: 301, last: 511 });
    expect(
      physicalIndexRange(4, 100, 511, 6),
      "a page before the last still stops at one page size"
    ).toStrictEqual({ first: 301, last: 400 });
  });

  it("uses the interface's number formatting when there is one, and bare digits when there is not", () => {
    expect(
      physicalIndexText(
        { formatNumber: (n: number) => `[${n}]` } as never,
        1,
        2,
        4,
        2
      ),
      "every number, not just the file total"
    ).toBe("[1]-[2] of [4]");
    expect(
      physicalIndexText({} as never, 4, 100, 316, 4),
      "without react-intl's formatter the bare digits are written"
    ).toBe("301-316 of 316");
    expect(physicalIndexText({} as never, 4, 100, 511, 4)).toBe(
      "301-511 of 511"
    );
  });
});
