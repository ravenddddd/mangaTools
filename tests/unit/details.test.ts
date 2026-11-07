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
import { NS } from "../../src/core/languages";
import { MangaDetailsPanel } from "../../src/gallery/details";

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
  NS.fields = true;
  NS.fieldLanguage = true;
  NS.fieldCensorship = true;
  NS.fieldTranslationGroup = true;
  NS.fieldOriginal = true;
  NS.showFlags = true;
  NS.openDetailsBlock = true;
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
    NS.fieldLanguage = false;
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
});
