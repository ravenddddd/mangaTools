// @vitest-environment jsdom
/**
 * The manga block in the details tab: the rows it draws for the values a
 * gallery carries, and the rule that a block with nothing to say is not drawn
 * at all.
 *
 * Ported from the details half of `tests/sections/03-detail-edit.js`. The block
 * portals itself into `.gallery-details`, so the test puts that element in the
 * document first — the same anchor the plugin hangs itself off in a page.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import { MangaDetailsPanel } from "../../src/features/gallery/details";
import { settings } from "../../src/core/settings";

const MANGA = "plugin.mangaTools.manga";

function detailsOf(values: { [key: string]: string }, galleryId = "1") {
  document.body.innerHTML =
    '<div class="gallery-details"><h4>Details</h4></div>';
  const panel = document.querySelector(".gallery-details") as HTMLElement;
  render(
    React.createElement(MangaDetailsPanel, {
      values: { [MANGA]: "true", ...values },
      galleryId,
    })
  );
  return panel;
}

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  // Every field on, as a library that has never been configured has it.
  settings.fields = true;
  settings.fieldLanguage = true;
  settings.fieldCensorship = true;
  settings.fieldTranslationGroup = true;
  settings.fieldOriginal = true;
  settings.showFlags = true;
  settings.openDetailsBlock = true;
});

describe("the details block", () => {
  it("draws a row for each value the gallery carries", () => {
    const panel = detailsOf({ "plugin.mangaTools.language": "ja" });
    const rows = [...panel.querySelectorAll(".manga-tools-detail")].map(
      (row) => row.textContent
    );
    expect(
      rows.some((row) => /Language:\s+Japanese/.test(row ?? "")),
      "the language row, named in the interface's own words"
    ).toBe(true);
  });

  it("leaves out a field that is switched off", () => {
    settings.fieldLanguage = false;
    const panel = detailsOf({
      "plugin.mangaTools.language": "ja",
      "plugin.mangaTools.censorship": "censored",
    });
    const text = panel.textContent || "";
    expect(text.includes("Japanese")).toBe(false);
    expect(text.includes("Censored"), "the row that is still on is drawn").toBe(
      true
    );
  });

  it("draws no block at all when there is nothing to say", () => {
    const panel = detailsOf({});
    expect(panel.querySelector(".manga-tools-panel-body")).toBeNull();
  });

  it("puts the raw mark on the language row, not in a row of its own", () => {
    const panel = detailsOf({
      "plugin.mangaTools.language": "zh-Hant",
      "plugin.mangaTools.original": "true",
    });
    const rows = [...panel.querySelectorAll(".manga-tools-detail")];

    expect(rows.length, "one row, not a row per field").toBe(1);
    expect(
      rows[0].textContent,
      "the mark follows the name it qualifies"
    ).toMatch(/\(raw\)\s*$/);
  });

  it("reads as the language alone for a work with no language", () => {
    const panel = detailsOf({ "plugin.mangaTools.language": "zxx" });
    const row = panel.querySelector(".manga-tools-detail") as HTMLElement;

    expect(row.textContent).toContain("No linguistic content");
    // A work with no language is raw by definition, so the bracket would only
    // repeat what the name has just said.
    expect(row.textContent).not.toContain("(raw)");
    expect(
      // The fake's Icon is Stash's component as a tag, so its class is the
      // `classname` attribute React gives a custom element rather than `class`.
      row.querySelector('[classname*="manga-tools-language-mark"]'),
      "this plugin's own mark where a flag would go"
    ).toBeTruthy();
  });

  it("draws an unrecognised value without a flag", () => {
    const panel = detailsOf({ "plugin.mangaTools.language": "klingon" });
    const row = panel.querySelector(".manga-tools-detail") as HTMLElement;

    expect(row.textContent).toContain("klingon");
    expect(
      row.querySelector(".fi"),
      "an unknown code has no flag, and the row must not leave a gap for one"
    ).toBeNull();
  });

  it("follows the open setting when it changes after mount", () => {
    settings.openDetailsBlock = false;
    document.body.innerHTML =
      '<div class="gallery-details"><h4>Details</h4></div>';
    const panel = document.querySelector(".gallery-details") as HTMLElement;
    const element = () =>
      React.createElement(MangaDetailsPanel, {
        values: { [MANGA]: "true", "plugin.mangaTools.language": "ja" },
        galleryId: "1",
      });
    const view = render(element());
    expect(
      panel.querySelector(".manga-tools-panel-body"),
      "starts collapsed"
    ).toBeNull();
    settings.openDetailsBlock = true;
    view.rerender(element());
    expect(
      panel.querySelector(".manga-tools-panel-body"),
      "opens when the setting arrives"
    ).toBeTruthy();
  });
});
