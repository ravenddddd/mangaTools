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
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { NS } from "../../src/core/languages";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import {
  SidebarCensorshipFilter,
  SidebarMangaFilter,
  SidebarOriginalFilter,
} from "../../src/features/filters/sidebar-filter";
import { makeFilterModel } from "./fakes/filter-model";

const section = (element: React.ReactElement) =>
  render(element).container.querySelector(
    ".sidebar-list-filter"
  ) as HTMLElement;

const open = (container: HTMLElement) => {
  fireEvent.click(container.querySelector(".collapse-button") as HTMLElement);
  return container.textContent || "";
};

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  NS.fields = true;
  NS.fieldCensorship = true;
  NS.fieldOriginal = true;
  NS.showFlags = true;
  NS.icons = { ...DEFAULT_ICONS };
  NS.enabledLanguages = null;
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
    expect(text).toContain("Yes");
    expect(text).toContain("No");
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
    expect(text).toContain("Yes");
  });
});
