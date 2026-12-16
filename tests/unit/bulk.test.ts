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
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import {
  BulkFieldsRow,
  captureSelection,
} from "../../src/features/gallery/bulk";
import { resetClient, storeOf } from "./fakes/store";
import { settings } from "../../src/core/settings";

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
  // Blank the dialog before unmounting: the component throws its pending values
  // away when it unmounts and the dialog's rows are gone, which is how a closed
  // dialog is recognised. Unmounting with the form still in place would keep
  // one case's picked values for the next.
  document.body.innerHTML = "";
  cleanup();
  window.history.replaceState({}, "", "/galleries");
  resetClient();
  captureSelection(new Set<string>());
  settings.fields = true;
  settings.fieldLanguage = true;
  settings.fieldCensorship = true;
  settings.fieldTranslationGroup = true;
  settings.fieldOriginal = true;
  settings.showFlags = true;
  settings.icons = { ...DEFAULT_ICONS };
  settings.deleteOnUnmark = false;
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

    const ids = [...(host()?.querySelectorAll("select") || [])].map((select) =>
      select.getAttribute("id")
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

/** The mark's checkbox, and the three states it has to express */
const mark = () =>
  document.querySelector("#manga_tools_manga") as HTMLInputElement;
const markState = () => ({
  checked: mark().checked,
  indeterminate: mark().indeterminate,
});
const fields = () => document.querySelectorAll('select[id^="manga_tools_"]');

describe("the mark's tri-state cycle", () => {
  it("keeps, marks, unmarks and keeps a mixed selection", async () => {
    // Gallery 8 is not in the store, so it is not manga: 1 + 8 is a mix.
    await storeOf([{ id: "1", custom_fields: MANGA }]);
    captureSelection(new Set(["1", "8"]));
    bulkForm();
    render(React.createElement(BulkFieldsRow));

    expect(markState(), "a mix is the indeterminate box").toStrictEqual({
      checked: false,
      indeterminate: true,
    });
    expect(
      fields().length,
      "a mixed selection names no values, so no fields are drawn yet"
    ).toBe(0);

    fireEvent.click(mark());
    expect(
      markState(),
      "mark first: the direction that removes nothing"
    ).toStrictEqual({ checked: true, indeterminate: false });
    expect(fields().length, "marking reveals the fields").toBeGreaterThan(0);

    fireEvent.click(mark());
    expect(markState(), "then unmark").toStrictEqual({
      checked: false,
      indeterminate: false,
    });
    expect(
      document.querySelector(".alert.alert-warning"),
      "and the removal is stated above the mark"
    ).toBeTruthy();
    expect(
      document.querySelector(".alert.alert-warning")?.textContent,
      "naming what this settings value will actually remove"
    ).toContain("Only the manga mark is removed");

    fireEvent.click(mark());
    expect(
      markState(),
      "a third click is back to leaving them alone"
    ).toStrictEqual({ checked: false, indeterminate: true });
  });

  it("has only two states for a selection that agrees", async () => {
    await storeOf([
      { id: "1", custom_fields: MANGA },
      { id: "6", custom_fields: MANGA },
    ]);
    captureSelection(new Set(["1", "6"]));
    bulkForm();
    render(React.createElement(BulkFieldsRow));

    expect(markState(), "all manga starts checked").toStrictEqual({
      checked: true,
      indeterminate: false,
    });
    fireEvent.click(mark());
    expect(markState(), "and one click unmarks").toStrictEqual({
      checked: false,
      indeterminate: false,
    });
    fireEvent.click(mark());
    expect(markState(), "the second returns to keeping them").toStrictEqual({
      checked: true,
      indeterminate: false,
    });

    cleanup();
    captureSelection(new Set(["8"]));
    bulkForm();
    render(React.createElement(BulkFieldsRow));
    expect(markState(), "no manga starts unchecked").toStrictEqual({
      checked: false,
      indeterminate: false,
    });
    fireEvent.click(mark());
    expect(markState(), "and one click marks").toStrictEqual({
      checked: true,
      indeterminate: false,
    });
    fireEvent.click(mark());
    expect(markState(), "back to leaving them alone").toStrictEqual({
      checked: false,
      indeterminate: false,
    });
  });

  it("states the unticked warning differently when values are kept", async () => {
    await storeOf([{ id: "1", custom_fields: MANGA }]);
    settings.deleteOnUnmark = false;
    captureSelection(new Set(["1"]));
    bulkForm();
    render(React.createElement(BulkFieldsRow));

    fireEvent.click(mark());
    expect(
      document.querySelector(".alert.alert-warning")?.textContent,
      "the setting promised to keep the values, and the warning says so"
    ).toContain("custom fields are kept");
  });
});

describe("the rows' prefill", () => {
  it("shows the value every selected gallery agrees on", async () => {
    await storeOf([
      {
        id: "1",
        custom_fields: {
          ...MANGA,
          "plugin.mangaTools.language": "ja",
          "plugin.mangaTools.censorship": "censored",
        },
      },
    ]);
    captureSelection(new Set(["1"]));
    bulkForm();
    render(React.createElement(BulkFieldsRow));

    const select = (id: string) =>
      document.querySelector(`select[id="${id}"]`) as HTMLSelectElement;
    expect(select("manga_tools_language").value).toBe("ja");
    expect(select("manga_tools_censorship").value).toBe("censored");
  });

  it("shows nothing for a selection that disagrees", async () => {
    await storeOf([
      {
        id: "1",
        custom_fields: { ...MANGA, "plugin.mangaTools.language": "ja" },
      },
      {
        id: "2",
        custom_fields: { ...MANGA, "plugin.mangaTools.language": "en" },
      },
    ]);
    captureSelection(new Set(["1", "2"]));
    bulkForm();
    render(React.createElement(BulkFieldsRow));

    expect(
      (
        document.querySelector(
          'select[id="manga_tools_language"]'
        ) as HTMLSelectElement
      ).value,
      "a mixed selection is the placeholder, as Stash's studio field behaves"
    ).toBe("");
  });

  it("treats case variants of one language as the same value", async () => {
    await storeOf([
      {
        id: "1",
        custom_fields: { ...MANGA, "plugin.mangaTools.language": "ja" },
      },
      {
        id: "2",
        custom_fields: { ...MANGA, "plugin.mangaTools.language": "JA" },
      },
    ]);
    captureSelection(new Set(["1", "2"]));
    bulkForm();
    render(React.createElement(BulkFieldsRow));

    expect(
      (
        document.querySelector(
          'select[id="manga_tools_language"]'
        ) as HTMLSelectElement
      ).value,
      "the shared canonical language is prefilled"
    ).toBe("ja");
  });

  it("treats a no-language gallery as raw", async () => {
    await storeOf([
      {
        id: "1",
        custom_fields: { ...MANGA, "plugin.mangaTools.language": "zxx" },
      },
    ]);
    captureSelection(new Set(["1"]));
    bulkForm();
    render(React.createElement(BulkFieldsRow));

    expect(
      document.querySelector(".manga-tools-original")?.className,
      "the raw chip agrees with the edit and details panels"
    ).toContain("active");
    expect(
      (
        document.querySelector(
          'select[id="manga_tools_translation_group"]'
        ) as HTMLSelectElement
      ).disabled,
      "and the group cannot be set on a gallery with no language"
    ).toBe(true);
  });

  it("updates the raw and group controls when no language is picked", async () => {
    await storeOf([
      {
        id: "1",
        custom_fields: {
          ...MANGA,
          "plugin.mangaTools.language": "ja",
          "plugin.mangaTools.translationGroup": "Lily Manga",
        },
      },
    ]);
    captureSelection(new Set(["1"]));
    bulkForm();
    render(React.createElement(BulkFieldsRow));

    fireEvent.change(
      document.querySelector(
        'select[id="manga_tools_language"]'
      ) as HTMLSelectElement,
      { target: { value: "zxx" } }
    );

    const chip = document.querySelector(".manga-tools-original") as HTMLElement;
    expect(chip.className, "the raw chip shows its raw state").toContain(
      "active"
    );
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    const group = document.querySelector(
      'select[id="manga_tools_translation_group"]'
    ) as HTMLSelectElement;
    expect(group.disabled, "the group is disabled").toBe(true);
    expect(group.value, "and its upcoming group removal is shown empty").toBe(
      ""
    );
  });

  it("renders a standalone original row when the group field is off", async () => {
    settings.fieldTranslationGroup = false;
    await storeOf([
      {
        id: "1",
        custom_fields: { ...MANGA, "plugin.mangaTools.language": "ja" },
      },
    ]);
    captureSelection(new Set(["1"]));
    bulkForm();
    render(React.createElement(BulkFieldsRow));

    const original = document.querySelector(
      "#manga_tools_original"
    ) as HTMLInputElement | null;
    expect(original, "the raw switch has a row of its own").toBeTruthy();
    expect(
      document.querySelector('select[id="manga_tools_translation_group"]'),
      "the group row stays hidden"
    ).toBeNull();

    fireEvent.click(original as HTMLInputElement);
    expect(
      (document.querySelector("#manga_tools_original") as HTMLInputElement)
        .checked,
      "clicking it sets raw"
    ).toBe(true);
  });

  it("offers the remove entry at the end of every row", async () => {
    await storeOf([{ id: "1", custom_fields: MANGA }]);
    captureSelection(new Set(["1"]));
    bulkForm();
    render(React.createElement(BulkFieldsRow));

    for (const id of ["manga_tools_language", "manga_tools_censorship"]) {
      const options = Array.from(
        (document.querySelector(`select[id="${id}"]`) as HTMLSelectElement)
          .options
      );
      const last = options[options.length - 1];
      expect(last.textContent, `${id} ends with the remove entry`).toBe(
        "Remove"
      );
      // The clear button already means "leave this field alone"; the sentinel is
      // the opposite answer, and both have to be reachable.
      expect(last.value).toBe("__manga_tools_remove__");
    }
  });
});
