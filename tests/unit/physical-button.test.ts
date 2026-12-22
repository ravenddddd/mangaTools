// @vitest-environment jsdom
/**
 * The physical-pages toolbar button: the filter rules it is built on and the
 * button itself.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { historyReplaces } from "./fakes/plugin-api";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import {
  PhysicalPagesButton,
  isPhysicalView,
  physicalQuery,
  repeatingPages,
} from "../../src/features/physical/physical-button";

const filter = (over: Record<string, unknown> = {}) =>
  ({ sortBy: "path", sortDirection: "ASC", ...over }) as never;

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  historyReplaces.length = 0;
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
        visible: true,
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
        visible: true,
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
      React.createElement(PhysicalPagesButton, {
        filter: null,
        files: null,
        visible: true,
      })
    );
    const button = document.querySelector(
      ".manga-tools-physical-button"
    ) as HTMLElement;

    fireEvent.click(button);
    expect(historyReplaces[historyReplaces.length - 1]?.search).toBe(
      "?sortby=path"
    );
  });

  it("asks for a retry when pressed after a load failure", () => {
    toolbar();
    let retries = 0;
    render(
      React.createElement(PhysicalPagesButton, {
        filter: null,
        files: null,
        visible: true,
        onRetry: () => {
          retries += 1;
        },
      })
    );
    fireEvent.click(
      document.querySelector(".manga-tools-physical-button") as HTMLElement
    );
    expect(retries).toBe(1);
  });

  it("is not drawn when the list does not own it", () => {
    toolbar();
    render(
      React.createElement(PhysicalPagesButton, {
        filter: null,
        files: null,
        visible: false,
      })
    );
    expect(document.querySelector(".manga-tools-physical-button")).toBeNull();
  });
});
