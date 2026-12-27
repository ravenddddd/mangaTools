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
import { layOut, settle, startReader } from "../support/reader";
import { fireEvent } from "@testing-library/react";
import {
  buildColumn,
  COLUMN_GAP,
  columnPageAt,
  columnPageScrollFraction,
  columnPlan,
  columnRowWidth,
  columnScrollFraction,
  columnScrolled,
  columnWidth,
  columnZoom,
  columnZoomLeft,
  forgetColumn,
  pageAtOffset,
  rowOffset,
  scrollColumnToFraction,
  setColumnZoom,
} from "../../src/features/lightbox/layout/scroll";
import { unmountStage } from "../../src/features/lightbox/stage";
import { reader } from "../../src/features/lightbox/reader-state";

const IDS = ["401", "402", "403", "404", "405"];

beforeEach(() => {
  resetClient();
});

describe("which page of a column is at the top", () => {
  // The decision first, on its own: this is arithmetic over where the rows are,
  // and a DOM does not lay anything out.
  const offsets = [0, 500, 1000, 1500];

  it("is the row the top edge falls in", () => {
    expect(pageAtOffset(offsets, 0, 1, 0)).toBe(0);
    expect(
      pageAtOffset(offsets, 1000, 1, 0),
      "after two pages of scrolling it is the third"
    ).toBe(2);
    expect(
      pageAtOffset(offsets, 499, 1, 0),
      "a row still below the top edge is the page being looked into"
    ).toBe(0);
    expect(
      pageAtOffset(offsets, 2000, 1, 0),
      "scrolled past the end, the last page rather than none"
    ).toBe(2);
    expect(pageAtOffset([], 0, 1, 0), "an empty column has no answer").toBe(-1);
  });
});

describe("where the column is scrolled", () => {
  const column = (scrollTop: number) => {
    const element = document.createElement("div");
    Object.defineProperty(element, "scrollHeight", {
      configurable: true,
      value: 1000,
    });
    Object.defineProperty(element, "clientHeight", {
      configurable: true,
      value: 200,
    });
    element.scrollTop = scrollTop;
    return element;
  };

  it("measures the scroll offset as a fraction of the scroll range", () => {
    expect(columnScrollFraction(column(0))).toBe(0);
    expect(columnScrollFraction(column(400))).toBe(0.5);
    expect(columnScrollFraction(column(1200))).toBe(1);
  });

  it("places a page where scrolling to it lands", () => {
    const element = column(0);
    [0, 300].forEach((top) => {
      const row = document.createElement("div");
      row.className = "manga-reader-scroll-page";
      Object.defineProperty(row, "offsetTop", {
        configurable: true,
        value: top,
      });
      element.appendChild(row);
    });
    expect(columnPageScrollFraction(element, 0)).toBe(0);
    expect(columnPageScrollFraction(element, 1)).toBeCloseTo(300 / 800);
  });

  it("moves the column to a fraction of its scroll range", () => {
    const element = column(0);
    scrollColumnToFraction(element, 0.5);
    expect(element.scrollTop).toBe(400);
    scrollColumnToFraction(element, 2);
    expect(element.scrollTop).toBe(800);
  });
});

describe("keeping the column's centre while zooming", () => {
  it("starts from the middle when the column first becomes wider than the viewport", () => {
    expect(columnZoomLeft(0, 1000, 1000, 2000)).toBe(500);
  });

  it("keeps the viewport centre on the same point of a zoomed column", () => {
    expect(columnZoomLeft(200, 1000, 2000, 3000)).toBe(550);
  });

  it("clamps to the new horizontal scroll range", () => {
    expect(
      columnZoomLeft(500, 1000, 2000, 1000),
      "zooming back to fit returns to the start"
    ).toBe(0);
    expect(columnZoomLeft(900, 1000, 1000, 500)).toBe(0);
    expect(columnZoomLeft(1000, 1000, 2000, 3000)).toBe(1750);
  });
});

describe("the column's width", () => {
  const fit = {
    width: 800,
    height: 600,
    mode: "screen" as const,
    scaleUp: false,
  };
  const small = { id: "small", width: 400, height: 600 };
  const large = { id: "large", width: 1600, height: 1200 };

  it("uses the widest row rather than only the first page", () => {
    const into = document.createElement("div");
    document.body.appendChild(into);
    layOut(into, { left: 0, top: 0, width: 1000, height: 1000 });
    const pages = [
      { id: "narrow", width: 100, height: 150 },
      { id: "wide", width: 500, height: 700 },
    ];
    buildColumn(into, pages, () => "");
    setColumnZoom(1);
    try {
      expect(columnWidth()).toBe(500);
    } finally {
      unmountStage();
      forgetColumn();
      into.remove();
    }
  });

  it("fits by window, width or original size", () => {
    expect(columnRowWidth(small, fit)).toBe(400);
    expect(columnRowWidth(large, fit)).toBe(600);

    const scaled = { ...fit, scaleUp: true };
    expect(columnRowWidth(small, scaled)).toBe(600);
    expect(columnRowWidth(large, scaled)).toBe(600);

    const width = { ...fit, mode: "width" as const };
    expect(columnRowWidth(small, width)).toBe(400);
    expect(columnRowWidth(large, width)).toBe(800);
    expect(columnRowWidth(small, { ...width, scaleUp: true })).toBe(800);
    expect(columnRowWidth(large, { ...width, scaleUp: true })).toBe(800);

    const original = { ...fit, mode: "original" as const, scaleUp: true };
    expect(columnRowWidth(small, original)).toBe(400);
    expect(columnRowWidth(large, original)).toBe(1600);
  });

  it("plans heights from each row's fitted width", () => {
    const plan = columnPlan([small, large], {
      ...fit,
      mode: "width",
      scaleUp: true,
    });
    expect(plan?.heights).toStrictEqual([1200, 600]);
    expect(plan?.offsets).toStrictEqual([0, 1200, 1800]);
    expect(columnPlan([small], null)).toBeNull();
  });

  it("refits when the fit mode changes from the options panel", async () => {
    const world = await startReader({
      galleryId: "83",
      ids: IDS,
      at: 1,
      mode: "scroll",
    });
    await settle();
    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 800, height: 600 });
    window.dispatchEvent(new Event("resize"));
    await settle();

    const row = () =>
      view.querySelector(".manga-reader-scroll-page") as HTMLElement;
    expect(Number.parseFloat(row().style.width)).toBe(600);

    const select = world.box.lightbox.querySelector(
      "#manga-reader-fit-mode"
    ) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "width" } });
    await settle();
    expect(Number.parseFloat(row().style.width)).toBe(800);

    fireEvent.change(select, { target: { value: "original" } });
    await settle();
    expect(Number.parseFloat(row().style.width)).toBe(1000);
  });
});

describe("the virtual column's geometry", () => {
  it("includes the flex gap in offsets, pads and scroll fractions", () => {
    const ROW = 400;
    const VIEW = 400;
    const PAGES = 30;
    const PAGE = 16;
    const WINDOW_START = PAGE - 3;
    const into = document.createElement("div");
    document.body.appendChild(into);
    layOut(into, { left: 0, top: 0, width: VIEW, height: VIEW });
    const pages = Array.from({ length: PAGES }, (_, index) => ({
      id: "p" + index,
      width: ROW,
      height: ROW,
    }));
    const total = PAGES * ROW + COLUMN_GAP * (PAGES + 1);
    Object.defineProperty(into, "scrollHeight", {
      configurable: true,
      value: total,
    });
    Object.defineProperty(into, "clientHeight", {
      configurable: true,
      value: VIEW,
    });
    buildColumn(into, pages, () => "");
    try {
      expect(rowOffset(into, 0), "the first row follows the top pad gap").toBe(
        COLUMN_GAP
      );
      expect(rowOffset(into, 4)).toBe(4 * ROW + COLUMN_GAP * 5);

      into.scrollTop = rowOffset(into, PAGE)!;
      columnScrolled(into);
      const topPad = into.querySelector(
        ".manga-reader-scroll-pad"
      ) as HTMLElement;
      expect(
        Number.parseFloat(topPad.style.height),
        "the top pad accounts for the gaps before the new window"
      ).toBe(WINDOW_START * ROW + COLUMN_GAP * WINDOW_START);
      expect(
        rowOffset(into, PAGE),
        "sliding the window does not move the row"
      ).toBe(into.scrollTop);
      expect(columnPageAt(into)).toBe(PAGE);
      expect(columnPageScrollFraction(into, PAGE)).toBeCloseTo(
        (PAGE * ROW + COLUMN_GAP * (PAGE + 1)) / (total - VIEW),
        5
      );
    } finally {
      unmountStage();
      forgetColumn();
      into.remove();
    }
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
