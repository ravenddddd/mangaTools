// @vitest-environment jsdom
/**
 * The sidebar's other sections: censorship, the mark, and the raw field.
 *
 * Ported from the rest of `tests/sections/06-sidebar.js`. The shell and the
 * valued section are pinned in `sidebar.test.ts`; these are the fields on top of
 * them — the two presence fields and the one over two fixed values.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import {
  SidebarCensorshipFilter,
  SidebarMangaFilter,
  SidebarOriginalFilter,
} from "../../src/features/filters/sidebar-filter";
import { makeFilterModel } from "./fakes/filter-model";
import { openSidebarSection } from "./fakes/sidebar";
import { settings } from "../../src/core/settings";

const section = (element: React.ReactElement) =>
  render(element).container.querySelector(
    ".sidebar-list-filter"
  ) as HTMLElement;

const open = (container: HTMLElement) => {
  openSidebarSection(container);
  return container.textContent || "";
};

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  settings.fields = true;
  settings.fieldCensorship = true;
  settings.fieldOriginal = true;
  settings.showFlags = true;
  settings.icons = { ...DEFAULT_ICONS };
  settings.enabledLanguages = null;
});

describe("the censorship section", () => {
  it("offers its two values", () => {
    const rendered = section(
      React.createElement(SidebarCensorshipFilter, {
        filter: makeFilterModel(),
      })
    );
    const text = open(rendered);
    expect(text).toContain("Censored");
    expect(text).toContain("Uncensored");
  });
});

describe("the mark's section", () => {
  it("offers marked and unmarked", () => {
    const rendered = section(
      React.createElement(SidebarMangaFilter, { filter: makeFilterModel() })
    );
    const text = open(rendered);
    // Stash's own two words, under this plugin's heading.
    expect(text).toContain("Is manga");
    expect(text).toContain("True");
    expect(text).toContain("False");
  });
});

describe("the raw section", () => {
  it("offers its two states, under the field's own words", () => {
    const rendered = section(
      React.createElement(SidebarOriginalFilter, { filter: makeFilterModel() })
    );
    const text = open(rendered);
    // Its own heading, Stash's own two words.
    expect(text).toContain("Is the original");
    expect(text).toContain("True");
  });
});
