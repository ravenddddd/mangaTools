// @vitest-environment jsdom
/**
 * The gallery list's sidebar sections: the shell every one of them goes
 * through, and the rows it offers once it is open.
 *
 * Ported from the first block of `tests/sections/06-sidebar.js`. The section is
 * handed the live filter model — the list's own object — and reads its
 * selection from it, so the test passes the same kind of model Stash would.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { NS } from "../../src/core/languages";
import { DEFAULT_ICONS } from "../../src/icons/icon-model";
import { SidebarLanguageFilter } from "../../src/filters/sidebar-filter";
import { makeFilterModel } from "./fakes/filter-model";

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  NS.fields = true;
  NS.fieldLanguage = true;
  NS.showFlags = true;
  NS.icons = { ...DEFAULT_ICONS };
  // `null`, not an empty set: no restriction is the absence of the setting, and an
  // empty set would mean "no language is enabled".
  NS.enabledLanguages = null;
});

describe("the language section", () => {
  it("draws the shell, with the field's own heading and this plugin's mark", () => {
    const { container } = render(
      React.createElement(SidebarLanguageFilter, { filter: makeFilterModel() })
    );

    const section = container.querySelector(".sidebar-list-filter");
    expect(section).toBeTruthy();
    expect(
      section?.textContent,
      "the heading is Stash's own word for the field"
    ).toContain("Language");
    expect(
      section?.querySelector(".manga-tools-sidebar-mark"),
      "every section wears the mark, so a reader can tell whose it is"
    ).toBeTruthy();
  });

  it("offers the languages once the section is opened", () => {
    const { container } = render(
      React.createElement(SidebarLanguageFilter, { filter: makeFilterModel() })
    );

    const button = container.querySelector(".collapse-button") as HTMLElement;
    fireEvent.click(button);

    const text = container.textContent || "";
    expect(text).toContain("Japanese");
    expect(text).toContain("Simplified Chinese");
  });
});
