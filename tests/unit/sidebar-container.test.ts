// @vitest-environment jsdom
/**
 * The sidebar's patch container: which sections go in, in what order, and what
 * happens on a Stash that has no container to put them in.
 *
 * Ported from the gating and container blocks of `tests/sections/06-sidebar.js`.
 * The container is handed nothing but its children, so a test hands it children
 * and the filter is published the way `FilteredGalleryList`'s own output does it.
 * The patch is called directly rather than through a render: it is a plain
 * function from `(props, output)` to an element tree, and what it returns is the
 * whole question.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { patches } from "./fakes/plugin-api";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import "../../src/core/fields";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import {
  currentSidebarFilter,
  publishSidebarFilter,
} from "../../src/features/filters/sidebar-filter";
import { makeFilterModel } from "./fakes/filter-model";
import "../../src/manage";
import { settings } from "../../src/core/settings";

/** The registered `after` patch for a target */
function patchFor(target: string) {
  const patch = patches.find(
    (entry) => entry.target === target && entry.order === "after"
  );
  expect(patch, `an after-patch on ${target}`).toBeTruthy();
  return patch?.fn as (props: unknown, output: unknown) => React.ReactNode;
}

/** The sidebar container's output for the filter currently published */
function containerOutput(output: React.ReactNode = null): React.ReactNode {
  return patchFor("FilteredGalleryList.SidebarSections")({}, output);
}

/** The headings the container draws, in the order they land */
function headings(tree: React.ReactNode): string[] {
  const { container } = render(React.createElement(React.Fragment, null, tree));
  return Array.from(
    container.querySelectorAll(".sidebar-list-filter .collapse-button span")
  )
    .map((span) => (span.textContent || "").trim())
    .filter(Boolean);
}

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  settings.fields = true;
  settings.fieldLanguage = true;
  settings.fieldCensorship = true;
  settings.fieldTranslationGroup = true;
  settings.fieldOriginal = true;
  settings.showFlags = true;
  settings.sidebarFilters = null;
  settings.icons = { ...DEFAULT_ICONS };
  settings.enabledLanguages = null;
  publishSidebarFilter(makeFilterModel());
});

describe("the sidebar container", () => {
  it("puts this plugin's sections before Stash's own", () => {
    const own = React.createElement("div", { className: "stash-own" });
    const { container } = render(
      React.createElement(
        React.Fragment,
        null,
        containerOutput(own) as React.ReactElement
      )
    );

    expect(headings(containerOutput(own))).toStrictEqual([
      "Is manga",
      "Language",
      "Censorship",
      "Translation group",
      "Is the original",
    ]);

    const first = container.querySelector(".sidebar-list-filter");
    const stash = container.querySelector(".stash-own");
    expect(
      first && stash && first.compareDocumentPosition(stash),
      "our sections come before Stash's, which keeps its own place"
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("draws nothing until the list has published its filter", () => {
    publishSidebarFilter(null);
    expect(
      containerOutput(null),
      "the container's own output is all there is"
    ).toBe(null);
  });

  it("honours the sidebarFilters setting, and the fields' own switches", () => {
    settings.sidebarFilters = new Set(["language"]);
    expect(
      headings(containerOutput()),
      "the mark is always offered; the four fields follow the setting"
    ).toStrictEqual(["Is manga", "Language"]);

    cleanup();
    settings.sidebarFilters = null;
    settings.fieldCensorship = false;
    expect(
      headings(containerOutput()),
      "a field that is switched off has no filter to draw"
    ).toStrictEqual([
      "Is manga",
      "Language",
      "Translation group",
      "Is the original",
    ]);
  });
});

describe("a Stash without the sidebar container", () => {
  beforeAll(() => {
    // The fake has no such component registered, which is the point: the patch
    // would register happily and never fire, and the sections would vanish
    // without a word.
    delete (
      window as unknown as {
        PluginApi: { components: Record<string, unknown> };
      }
    ).PluginApi.components["FilteredGalleryList.SidebarSections"];
  });

  it("says so once, when the gallery list first renders", () => {
    const complaints: string[] = [];
    const spy = vi
      .spyOn(console, "error")
      .mockImplementation((...args: unknown[]) => {
        complaints.push(args.map(String).join(" "));
      });
    try {
      // The list's output is where the plugin notices: rendering the list is
      // the proof that its module — and the container's — would have loaded.
      patchFor("FilteredGalleryList")(
        {},
        React.createElement("div", { className: "list" })
      );
    } finally {
      spy.mockRestore();
    }

    expect(
      complaints.some((line) =>
        line.includes("no FilteredGalleryList.SidebarSections")
      ),
      "the loss is reported rather than drawn as an empty sidebar"
    ).toBe(true);
  });

  it("publishes the filter the sections read, from the list's own output", () => {
    const model = makeFilterModel();
    patchFor("FilteredGalleryList")(
      {},
      React.createElement("div", { filter: model } as never)
    );

    expect(
      currentSidebarFilter(),
      "the sidebar reads it on the same pass"
    ).toBe(model);
  });
});
