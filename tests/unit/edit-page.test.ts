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
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import { NS } from "../../src/core/languages";
import { MangaFieldBlock } from "../../src/gallery/edit-page";

const MANGA = "plugin.mangaTools.manga";

/** An edit form with the row the block hangs itself off */
function editForm(): HTMLElement {
  document.body.innerHTML =
    '<form><div class="form-group" data-field="studio_id"><label>Studio</label></div></form>';
  return document.querySelector('[data-field="studio_id"]') as HTMLElement;
}

function block(values: { [key: string]: string } = {}) {
  render(
    React.createElement(MangaFieldBlock, {
      values: { [MANGA]: "true", ...values },
    })
  );
  return document.querySelector(
    ".manga-tools-field-host"
  ) as HTMLElement | null;
}

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  window.history.replaceState({}, "", "/galleries/1");
  NS.fields = true;
  NS.fieldLanguage = true;
  NS.fieldCensorship = true;
  NS.fieldTranslationGroup = true;
  NS.fieldOriginal = true;
  NS.openEditBlock = true;
  NS.hidePerformers = false;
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

    const ids = [...(host?.querySelectorAll("x-select") || [])].map((select) =>
      select.getAttribute("inputid")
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
      'x-select[inputid="manga_tools_translation_group"]'
    );
    expect(
      group?.getAttribute("isdisabled"),
      "there is no group to enter for the original text"
    ).toBe("true");
  });

  it("draws nothing when every field is switched off", () => {
    editForm();
    NS.fieldLanguage = false;
    NS.fieldCensorship = false;
    NS.fieldTranslationGroup = false;
    NS.fieldOriginal = false;
    NS.hidePerformers = true;

    const host = block({ "plugin.mangaTools.language": "ja" });
    expect(
      host?.innerHTML,
      "the mount point stays, but nothing is drawn into it"
    ).toBe("");
  });

  it("steps the performers row aside when the setting asks", () => {
    editForm();
    NS.hidePerformers = true;
    const host = block({ "plugin.mangaTools.language": "ja" });
    expect(host?.classList.contains("hide-performers")).toBe(true);
  });
});
