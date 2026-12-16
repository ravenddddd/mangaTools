// @vitest-environment jsdom
/**
 * The third way of laying the pages out: the whole gallery as one column.
 *
 * Ported from `tests/reader/12-column.js`. A second renderer rather than a third
 * setting — a screen at a time is discrete and a column is not — and what the two
 * share is the reader's place: a page.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { settle, startReader } from "../support/reader";
import {
  columnZoom,
  pageAtTop,
} from "../../src/features/lightbox/layout/scroll";
import { reader } from "../../src/features/lightbox/reader-state";

const IDS = ["401", "402", "403", "404", "405"];

beforeEach(() => {
  resetClient();
});

describe("which page of a column is at the top", () => {
  // The decision first, on its own: this is arithmetic over where the rows are,
  // and a DOM does not lay anything out.
  const box = (top: number, bottom: number) => ({ top, bottom });

  it("is the row the top edge falls in", () => {
    expect(pageAtTop([box(0, 500), box(500, 1000), box(1000, 1500)], 0)).toBe(
      0
    );
    expect(
      pageAtTop([box(-1000, -500), box(-500, 0), box(0, 500)], 0),
      "after two pages of scrolling it is the third"
    ).toBe(2);
    expect(
      pageAtTop([box(0, 500), box(500, 1000)], 499),
      "a row still below the top edge is the page being looked into"
    ).toBe(0);
    expect(
      pageAtTop([box(-900, -400)], 0),
      "scrolled past the end, the last page rather than none"
    ).toBe(0);
    expect(pageAtTop([], 0), "an empty column has no answer").toBe(-1);
  });
});

describe("the column itself", () => {
  it("lays every page out in reading order, each row its own height", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      mode: "scroll",
    });

    const container = world.container;
    expect(
      container?.classList.contains("is-scroll"),
      "the container a screen would go in becomes a scroll box"
    ).toBe(true);

    const rows = [
      ...(container?.querySelectorAll(".manga-reader-scroll-page") || []),
    ];
    // Both the count and the order below are what a column has to get right.
    expect(rows.length, "a row for every page").toBe(5);
    expect(
      rows.map((row) => row.querySelector("img")?.getAttribute("src"))
    ).toStrictEqual(IDS.map((id) => "/image/" + id + "/image"));
    expect(
      (rows[0] as HTMLElement).style.aspectRatio,
      "each row reserving the height its page asks for"
    ).toBe("1000 / 1500");
  });

  it("forgets the column and its scrolling class when closed", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      mode: "scroll",
    });
    const lightbox = world.box.lightbox;
    expect(
      lightbox.classList.contains("manga-reader-position-scrolling"),
      "the column marks the lightbox while it is up"
    ).toBe(true);

    lightbox.remove();
    await settle();

    expect(reader.columnFor).toBeNull();
    expect(columnZoom(), "the zoom is forgotten with the column").toBe(1);
    expect(reader.fittedWith, "and its fit").toBeNull();
    expect(
      lightbox.classList.contains("manga-reader-position-scrolling"),
      "the mark goes with the column"
    ).toBe(false);
  });
});
