// @vitest-environment jsdom
/**
 * The bulk edit dialog's manga rows: a mount point between Stash's "studio" and
 * "performers" rows, the tri-state mark, and the fields it guards.
 *
 * Ported from the bulk block of `tests/sections/09-bulk.js`. The dialog is
 * built the way Stash builds one — a form whose rating row identifies it and
 * whose studio row the rows hang off — because `bulkAnchor()` searches inside
 * the dialog's own form rather than the page.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import { NS } from "../../src/core/languages";
import { DEFAULT_ICONS } from "../../src/icons/icon-model";
import { BulkFieldsRow, captureSelection } from "../../src/gallery/bulk";
import { resetClient, storeOf } from "./fakes/store";

const MANGA = { "plugin.mangaTools.manga": "true" };

/** A bulk dialog, as Stash draws one */
function bulkForm(): HTMLElement {
  document.body.innerHTML = `
    <form>
      <div data-field="rating"><label>Rating</label></div>
      <div data-field="studio"><label>Studio</label></div>
      <div data-field="performers"><label>Performers</label></div>
    </form>`;
  return document.querySelector('[data-field="studio"]') as HTMLElement;
}

const host = () =>
  document.querySelector(".manga-tools-field-host") as HTMLElement | null;

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  window.history.replaceState({}, "", "/galleries");
  resetClient();
  captureSelection(new Set<string>());
  NS.fields = true;
  NS.fieldLanguage = true;
  NS.fieldCensorship = true;
  NS.fieldTranslationGroup = true;
  NS.fieldOriginal = true;
  NS.showFlags = true;
  NS.icons = { ...DEFAULT_ICONS };
});

describe("the bulk dialog's manga rows", () => {
  it("mounts between the studio and performers rows", () => {
    const studio = bulkForm();
    render(React.createElement(BulkFieldsRow));

    const placed = host();
    expect(placed, "the mount point the dialog gets").toBeTruthy();
    expect(studio.nextElementSibling).toBe(placed);
    expect(
      placed?.querySelector('input[type="checkbox"]'),
      "the mark is a checkbox, so it can say all, none or a mix"
    ).toBeTruthy();
  });

  it("draws the fields only for a selection that is being kept as manga", async () => {
    await storeOf([{ id: "1", custom_fields: MANGA }]);
    captureSelection(new Set(["1"]));

    bulkForm();
    render(React.createElement(BulkFieldsRow));

    const ids = [...(host()?.querySelectorAll("x-select") || [])].map(
      (select) => select.getAttribute("inputid")
    );
    expect(ids).toContain("manga_tools_language");
    expect(ids).toContain("manga_tools_censorship");
  });

  it("draws nothing outside a gallery route", () => {
    window.history.replaceState({}, "", "/scenes/5");
    bulkForm();
    render(React.createElement(BulkFieldsRow));
    expect(host()).toBeNull();
  });
});
