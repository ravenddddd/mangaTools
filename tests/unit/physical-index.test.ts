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
  physicalIndexText,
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
  // Put the module back to "the line is Stash's" — it remembers what it owned.
  restorePhysicalIndex();
  document.body.innerHTML = "";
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

describe("the line's numbers", () => {
  it("goes through the interface's number formatting when there is one", () => {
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
  });
});
