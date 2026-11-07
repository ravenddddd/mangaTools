// @vitest-environment jsdom
/**
 * The dialog's tag row: Stash's tags, worded the way this plugin words them.
 *
 * Ported from the tag-row block of `tests/sections/07-dialog.js`. The list's row
 * reports the filter the list is applied to; the dialog's reports the dialog's
 * working copy, which for the language lives in this plugin's card — so the two
 * are worded differently, and the card draws nothing of its own once Stash's tag
 * has been written into.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { NS } from "../../src/core/languages";
// The field names are published by this module; the tag test reads them.
import "../../src/core/fields";
import "../../src/filters/dialog-filter";

/** Stash's tag, as its dialog draws one */
function tag(text: string): HTMLElement {
  document.body.innerHTML = `<div class="edit-filter-dialog">
      <div class="dialog-content">
        <div class="filter-tags"><span class="tag-item">${text}</span></div>
      </div>
    </div>`;
  return document.querySelector(".tag-item") as HTMLElement;
}

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("the dialog's tag row", () => {
  it("words Stash's tag, and leaves the card nothing to draw", () => {
    const element = tag("plugin.mangaTools.language (custom field) is ja");

    NS.manageDialogTags(["Language is Japanese"]);
    expect(
      element.firstChild?.nodeValue,
      "Stash's tag is written into, not replaced"
    ).toBe("Language is Japanese");
    expect(
      NS.ownTagLabels(["Language is Japanese"]),
      "and the card has nothing left for itself"
    ).toStrictEqual([]);
  });

  it("recognises a label that ends with a space", () => {
    // An (Any)/(None) tag is Stash's format string with an empty value, so the
    // space before it is the label's last character.
    tag("plugin.mangaTools.language (custom field) is not null");
    expect(
      NS.ownTagLabels(["Language is not null "]),
      "the mark holds the same label, trailing space and all"
    ).toStrictEqual([]);
  });

  it("draws the labels that have no tag to go into", () => {
    tag("plugin.mangaTools.language (custom field) is ja");
    NS.manageDialogTags(["Language is Japanese"]);
    // More labels than tags: the extra conditions have nowhere to go, so they are
    // the card's to draw — the dialog that had no language at all when it opened.
    expect(
      NS.ownTagLabels(["Language is Japanese", "Language is not censor"])
    ).toStrictEqual(["Language is not censor"]);
  });
});
