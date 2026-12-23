// @vitest-environment jsdom
/**
 * The manga block on Stash's gallery edit form: three selectors, mounted after
 * the studio row, and the performers row stepping aside when the setting asks.
 *
 * Ported from the edit half of `tests/sections/03-detail-edit.js`. The block
 * portals into Stash's own form, so the test builds the anchor Stash leaves —
 * a `.form-group[data-field="studio_id"]` — the way an edit page has one.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { MangaFieldBlock } from "../../src/features/gallery/edit-page";
import type { MangaToolsCustomFields } from "../../src/core/plugin-api";
import { resetClient, storeOf } from "./fakes/store";
import { settings } from "../../src/core/settings";
import { recordPendingFields } from "../../src/core/fields/pending-fields";
import { pendingValuesOf } from "./fakes/pending";

const MANGA = "plugin.mangaTools.manga";

/** An edit form with the row the block hangs itself off */
function editForm(): HTMLElement {
  document.body.innerHTML =
    '<form><div class="form-group" data-field="studio_id"><label>Studio</label></div></form>';
  return document.querySelector('[data-field="studio_id"]') as HTMLElement;
}

type Values = { [key: string]: string };

function block(
  values: Values = {},
  onChange?: (next: Values) => void
): HTMLElement | null {
  render(
    React.createElement(MangaFieldBlock, {
      values: { [MANGA]: "true", ...values },
      onChange: onChange as unknown as (values: MangaToolsCustomFields) => void,
    })
  );
  return document.querySelector(
    ".manga-tools-field-host"
  ) as HTMLElement | null;
}

/** The group field's control, and the seam that types into it */
const groupSelect = (host: HTMLElement) =>
  host.querySelector(
    'select[id="manga_tools_translation_group"]'
  ) as HTMLSelectElement & { mangaInputChange: (text: string) => void };

const optionValues = (select: HTMLSelectElement) =>
  [...select.options].map((option) => option.value).filter(Boolean);

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  window.history.replaceState({}, "", "/galleries/1");
  resetClient();
  settings.fields = true;
  settings.fieldLanguage = true;
  settings.fieldCensorship = true;
  settings.fieldTranslationGroup = true;
  settings.fieldOriginal = true;
  settings.openEditBlock = true;
  settings.hidePerformers = false;
  settings.showFlags = true;
});

describe("the edit form's manga block", () => {
  it("mounts after the studio row, with a selector for each field", () => {
    const studio = editForm();
    const host = block({ "plugin.mangaTools.language": "ja" });

    expect(host).toBeTruthy();
    expect(
      studio.nextElementSibling,
      "the block sits directly after the row it hangs off"
    ).toBe(host);

    const ids = [...(host?.querySelectorAll("select") || [])].map((select) =>
      select.getAttribute("id")
    );
    // Censorship first: it is about the copy in hand, the other two about where
    // the text came from — the same order the details block uses.
    expect(ids).toStrictEqual([
      "manga_tools_censorship",
      "manga_tools_language",
      "manga_tools_translation_group",
    ]);
  });

  it("disables the group selector for a gallery that is the original", () => {
    editForm();
    const host = block({
      "plugin.mangaTools.language": "ja",
      "plugin.mangaTools.original": "true",
    });
    const group = host?.querySelector(
      'select[id="manga_tools_translation_group"]'
    );
    expect(
      group?.getAttribute("disabled"),
      "there is no group to enter for the original text"
    ).not.toBeNull();
  });

  it("gives the standalone original switch the normal tooltip when enabled", () => {
    settings.fieldTranslationGroup = false;
    editForm();
    const host = block({ "plugin.mangaTools.language": "ja" }) as HTMLElement;
    const original = host.querySelector(
      "#manga_tools_original"
    ) as HTMLInputElement;
    expect(original.disabled).toBe(false);
    expect(original.title).toBe(
      "Mark as raw: the original text, no translation group"
    );
  });

  it("draws nothing when every field is switched off", () => {
    editForm();
    settings.fieldLanguage = false;
    settings.fieldCensorship = false;
    settings.fieldTranslationGroup = false;
    settings.fieldOriginal = false;
    settings.hidePerformers = true;

    const host = block({ "plugin.mangaTools.language": "ja" });
    expect(
      host?.innerHTML,
      "the mount point stays, but nothing is drawn into it"
    ).toBe("");
    expect(
      host?.classList.contains("hide-performers"),
      "and it does not hide Stash's performers row either"
    ).toBe(false);
  });

  it("steps the performers row aside when the setting asks", () => {
    editForm();
    settings.hidePerformers = true;
    const host = block({ "plugin.mangaTools.language": "ja" });
    expect(host?.classList.contains("hide-performers")).toBe(true);
  });

  it("removes the hide-performers class when the block unmounts", () => {
    editForm();
    settings.hidePerformers = true;
    const view = render(
      React.createElement(MangaFieldBlock, {
        values: { [MANGA]: "true" },
        onChange: () => undefined,
      })
    );
    const host = document.querySelector(
      ".manga-tools-field-host"
    ) as HTMLElement;
    expect(host.classList.contains("hide-performers")).toBe(true);
    view.unmount();
    expect(
      host.classList.contains("hide-performers"),
      "an unmarked page no longer hides Stash's performers row"
    ).toBe(false);
  });

  it("follows the open setting when it changes after mount", () => {
    settings.openEditBlock = false;
    editForm();
    const values = { [MANGA]: "true" };
    const view = render(
      React.createElement(MangaFieldBlock, {
        values,
        onChange: () => undefined,
      })
    );
    expect(
      document.querySelector("#manga_tools_language"),
      "starts collapsed"
    ).toBeNull();
    settings.openEditBlock = true;
    view.rerender(
      React.createElement(MangaFieldBlock, {
        values,
        onChange: () => undefined,
      })
    );
    expect(
      document.querySelector("#manga_tools_language"),
      "opens when the setting arrives"
    ).toBeTruthy();
  });
});

const TG = "plugin.mangaTools.translationGroup";
const ORIGINAL = "plugin.mangaTools.original";

/** The library the group menu reads its names from */
async function library(): Promise<void> {
  await storeOf([
    {
      id: "1",
      custom_fields: { [MANGA]: "true", [TG]: "Lily Manga" },
    },
    {
      id: "2",
      custom_fields: { [MANGA]: "true", [TG]: "Aozora" },
    },
    {
      id: "4",
      // Typed with its spaces; the same group as gallery 1's once trimmed.
      custom_fields: { [MANGA]: "true", [TG]: "  Lily Manga  " },
    },
  ]);
}

describe("the translation group's row", () => {
  it("offers each group in the library once, in name order", async () => {
    await library();
    editForm();
    const host = block({ [TG]: "Lily Manga" }) as HTMLElement;

    expect(
      optionValues(groupSelect(host)),
      "a name that trims to one in use is not a second group"
    ).toStrictEqual(["Aozora", "Lily Manga"]);
  });

  it("writes every keystroke into Stash's form, which is where the value lives", async () => {
    await library();
    editForm();
    const edits: Values[] = [];
    const host = block({ [TG]: "Lily Manga", other: "x" }, (next) =>
      edits.push(next)
    ) as HTMLElement;

    groupSelect(host).mangaInputChange("Lily Mang");

    expect(edits[0][TG], "the box is a text box in a select's clothing").toBe(
      "Lily Mang"
    );
    expect(edits[0].other, "and the rest of the map is left alone").toBe("x");
  });

  it("treats a box of spaces as nothing, and a pick as its own spelling", async () => {
    await library();
    editForm();
    const edits: Values[] = [];
    const host = block({ [TG]: "Lily Manga", other: "x" }, (next) =>
      edits.push(next)
    ) as HTMLElement;

    groupSelect(host).mangaInputChange("   ");
    expect(
      TG in edits[0],
      "whitespace reads as empty everywhere else, so it removes the key"
    ).toBe(false);

    // Choosing from the list is how a name typed in another case is put right.
    fireEvent.change(groupSelect(host), { target: { value: "Aozora" } });
    expect(edits[1][TG]).toBe("Aozora");
  });

  it("lets a manual edit supersede a pending quiet write", async () => {
    await library();
    editForm();
    recordPendingFields("1", { [TG]: "" });
    const host = block({ [TG]: "Lily Manga" }, () => undefined) as HTMLElement;

    groupSelect(host).mangaInputChange("Aozora");

    expect(
      pendingValuesOf("1"),
      "typing a group drops the pending quiet clear from the Save merge"
    ).toStrictEqual({});
  });

  it("takes the group with the raw mark, and puts it back once", async () => {
    await library();
    editForm();
    const marked: Values[] = [];
    const host = block({ [TG]: "Lily Manga", other: "x" }, (next) =>
      marked.push(next)
    ) as HTMLElement;

    fireEvent.click(host.querySelector(".manga-tools-original") as HTMLElement);
    expect(
      marked[0],
      "a gallery holding both a group and the raw mark has answered twice"
    ).toStrictEqual({ [MANGA]: "true", other: "x", [ORIGINAL]: "true" });

    // The name waits outside the gallery; un-marking is the undo, in one write.
    cleanup();
    editForm();
    const restored: Values[] = [];
    const raw = block({ [ORIGINAL]: "true", other: "x" }, (next) =>
      restored.push(next)
    ) as HTMLElement;
    const chip = raw.querySelector(".manga-tools-original") as HTMLElement;
    expect(chip.title, "the tooltip is the normal clear-mark text").toBe(
      "No longer raw — clear the mark"
    );

    fireEvent.click(chip);
    expect(restored[0]).toStrictEqual({
      [MANGA]: "true",
      other: "x",
      [TG]: "Lily Manga",
    });

    // One shot: the name was given back and the memory dropped with it.
    cleanup();
    editForm();
    const again: Values[] = [];
    const second = block({ [ORIGINAL]: "true", other: "x" }, (next) =>
      again.push(next)
    ) as HTMLElement;
    fireEvent.click(
      second.querySelector(".manga-tools-original") as HTMLElement
    );
    expect(again[0], "un-marking again restores nothing").toStrictEqual({
      [MANGA]: "true",
      other: "x",
    });
  });

  it("suggests the language the group's galleries usually carry", async () => {
    await storeOf([
      {
        id: "1",
        custom_fields: {
          [MANGA]: "true",
          [TG]: "Lily Manga",
          "plugin.mangaTools.language": "ja",
        },
      },
      {
        id: "2",
        custom_fields: {
          [MANGA]: "true",
          [TG]: "Lily Manga",
          "plugin.mangaTools.language": "ja",
        },
      },
    ]);
    editForm();
    const edits: Values[] = [];
    const host = block({ [TG]: "Lily Manga", other: "x" }, (next) =>
      edits.push(next)
    ) as HTMLElement;

    const chip = host.querySelector(
      ".manga-tools-chip:not(.manga-tools-original)"
    ) as HTMLElement;
    expect(
      chip,
      "the row offers the usual language beside its field"
    ).toBeTruthy();

    fireEvent.click(chip);
    expect(edits[0]["plugin.mangaTools.language"]).toBe("ja");
  });

  it("applies the no-language side effects when the suggestion is zxx", async () => {
    await storeOf([
      {
        id: "1",
        custom_fields: {
          [MANGA]: "true",
          [TG]: "Lily Manga",
          "plugin.mangaTools.language": "zxx",
        },
      },
      {
        id: "2",
        custom_fields: {
          [MANGA]: "true",
          [TG]: "Lily Manga",
          "plugin.mangaTools.language": "zxx",
        },
      },
    ]);
    editForm();
    const edits: Values[] = [];
    const host = block(
      {
        [TG]: "Lily Manga",
        "plugin.mangaTools.language": "ja",
        other: "x",
      },
      (next) => edits.push(next)
    ) as HTMLElement;

    const chip = host.querySelector(
      ".manga-tools-chip:not(.manga-tools-original)"
    ) as HTMLElement;
    fireEvent.click(chip);
    expect(edits[0]["plugin.mangaTools.language"]).toBe("zxx");
    expect(edits[0][ORIGINAL]).toBe("true");
    expect(TG in edits[0], "the group goes with the no-language choice").toBe(
      false
    );
  });
});
