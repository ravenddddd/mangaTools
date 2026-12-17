// @vitest-environment jsdom
/**
 * Reading a gallery by the files it actually contains: the three rules the
 * button is built on, and the button itself.
 *
 * Ported from the physical-page blocks of `tests/sections/10-physical-grid.js`.
 * The mode only does anything on an unfiltered list sorted by path ascending —
 * three conditions a reader can break without noticing — so the button both
 * says the state and is the fix.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { historyReplaces } from "./fakes/plugin-api";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { settings } from "../../src/core/settings";
import {
  PhysicalPagesButton,
  isPhysicalView,
  physicalQuery,
  repeatingPages,
} from "../../src/features/physical/physical-button";
import {
  physicalIndexRange,
  physicalIndexText,
  physicalPagePlan,
} from "../../src/features/physical/physical-grid";

const filter = (over: Record<string, unknown> = {}) =>
  ({ sortBy: "path", sortDirection: "ASC", ...over }) as never;

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  historyReplaces.length = 0;
  settings.readerTakeover = true;
});

describe("when the list is in physical-page view", () => {
  it("needs path order, ascending, and nothing else filtering it", () => {
    expect(isPhysicalView(null)).toBe(false);
    expect(isPhysicalView(filter())).toBe(true);
    expect(isPhysicalView(filter({ sortDirection: "asc" }))).toBe(true);
    expect(isPhysicalView(filter({ sortBy: "date" }))).toBe(false);
    expect(isPhysicalView(filter({ sortDirection: "DESC" }))).toBe(false);
    expect(isPhysicalView(filter({ searchTerm: "x" }))).toBe(false);
    expect(isPhysicalView(filter({ criteria: [{}] }))).toBe(false);
  });
});

describe("the query that puts it there", () => {
  it("clears the filter and sets path order, keeping how the list is looked at", () => {
    expect(
      physicalQuery("?q=a&c=b&p=2&sortdir=desc&sortby=date&perPage=40")
    ).toBe("?sortby=path&perPage=40");
  });

  it("has nothing to keep when there is nothing to clear", () => {
    expect(physicalQuery(undefined)).toBe("?sortby=path");
    expect(physicalQuery("")).toBe("?sortby=path");
  });
});

describe("how many pages are a repeat", () => {
  it("counts occurrences minus distinct images", () => {
    expect(
      repeatingPages([
        { imageId: "1" },
        { imageId: "2" },
        { imageId: "1" },
        { imageId: "3" },
      ])
    ).toBe(1);
    expect(repeatingPages([{ imageId: "1" }])).toBe(0);
    expect(repeatingPages([])).toBe(0);
    expect(repeatingPages(null)).toBe(0);
  });
});

describe("the button", () => {
  const toolbar = () => {
    document.body.innerHTML =
      '<div class="popover"><div class="zoom-slider-container" id="popover-slider"></div></div>' +
      '<div class="filtered-list-toolbar"><div class="zoom-slider-container" id="toolbar-slider"></div></div>';
    window.history.replaceState({}, "", "/galleries/1");
  };

  it("is drawn at the end of the toolbar, pressed when the list is in the mode", () => {
    toolbar();
    render(
      React.createElement(PhysicalPagesButton, {
        filter: filter(),
        files: [{ imageId: "1" }, { imageId: "1" }],
      })
    );

    const button = document.querySelector(".manga-tools-physical-button");
    expect(button).toBeTruthy();
    expect(button?.getAttribute("aria-pressed")).toBe("true");
    expect(
      button?.querySelector(".fa-icon"),
      "the button draws its icon"
    ).toBeTruthy();
    expect(
      document.querySelector(".manga-tools-physical-host")
        ?.previousElementSibling,
      "the mount point follows the toolbar's slider, not the popover's"
    ).toBe(document.getElementById("toolbar-slider"));
  });

  it("is not pressed when there are no physical files to show", () => {
    toolbar();
    render(
      React.createElement(PhysicalPagesButton, {
        filter: filter(),
        files: [],
      })
    );

    const button = document.querySelector(
      ".manga-tools-physical-button"
    ) as HTMLElement;
    expect(button).toBeTruthy();
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("puts the list into the mode when pressed", () => {
    toolbar();
    render(
      React.createElement(PhysicalPagesButton, { filter: null, files: null })
    );
    const button = document.querySelector(
      ".manga-tools-physical-button"
    ) as HTMLElement;

    fireEvent.click(button);
    expect(historyReplaces[historyReplaces.length - 1]?.search).toBe(
      "?sortby=path"
    );
  });

  it("is not drawn while the reader takeover is off", () => {
    settings.readerTakeover = false;
    toolbar();
    render(
      React.createElement(PhysicalPagesButton, { filter: null, files: null })
    );
    expect(document.querySelector(".manga-tools-physical-button")).toBeNull();
  });
});

describe("the physical page plan", () => {
  // Stash's page count, capped to what the files can fill: a page Stash offers
  // that the files cannot fill would be drawn empty.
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

  it("does not offer a page the files cannot fill, nor raise the count", () => {
    expect(
      physicalPagePlan(2, 2, 2),
      "the files set a floor under the count, not a ceiling over it"
    ).toStrictEqual({ pages: 1, perPage: 2 });
    expect(physicalPagePlan(2, 2, 3)).toStrictEqual({ pages: 2, perPage: 2 });
  });
});

describe("the count line's numbers", () => {
  it("range Stash's way, with the file total in place of the image count", () => {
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

  it("is written with the interface's number formatting when there is one", () => {
    expect(
      physicalIndexText({} as never, 4, 100, 316, 4),
      "without react-intl's formatter the bare digits are written"
    ).toBe("301-316 of 316");
    expect(physicalIndexText({} as never, 4, 100, 511, 4)).toBe(
      "301-511 of 511"
    );
  });
});
