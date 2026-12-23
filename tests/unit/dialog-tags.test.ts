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
import {
  dialogRowTags,
  manageDialogFieldTags,
  tagRemoveTarget,
} from "../../src/features/filters/dialog-tags";
import { isTagOf } from "../../src/features/filters/filter-ui";
import { relabelAllListTags } from "../../src/features/filters/filter-tags";
import {
  conditionsOf,
  customFieldsCriterion,
  makeFilterModel,
} from "./fakes/filter-model";
import type { MangaToolsCustomFieldCondition } from "../../src/core/plugin-api";

const relabelTags = (conditions: MangaToolsCustomFieldCondition[]) =>
  relabelAllListTags(makeFilterModel([customFieldsCriterion(conditions)]));

const manageDialogTags = (labels: string[]) =>
  manageDialogFieldTags("language", labels);

const ownTagLabels = (labels: string[]) => {
  const dialog = document.querySelector(".edit-filter-dialog");
  const count = dialog
    ? dialogRowTags(dialog).filter((tag) => isTagOf("language", tag)).length
    : 0;
  return labels.slice(count);
};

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

    manageDialogTags(["Language is Japanese"]);
    expect(
      element.firstChild?.nodeValue,
      "Stash's tag is written into, not replaced"
    ).toBe("Language is Japanese");
    expect(
      ownTagLabels(["Language is Japanese"]),
      "and the card has nothing left for itself"
    ).toStrictEqual([]);
  });

  it("recognises a label that ends with a space", () => {
    // An (Any)/(None) tag is Stash's format string with an empty value, so the
    // space before it is the label's last character.
    tag("plugin.mangaTools.language (custom field) is not null");
    expect(
      ownTagLabels(["Language is not null "]),
      "the mark holds the same label, trailing space and all"
    ).toStrictEqual([]);
  });

  it("draws the labels that have no tag to go into", () => {
    tag("plugin.mangaTools.language (custom field) is ja");
    manageDialogTags(["Language is Japanese"]);
    // More labels than tags: the extra conditions have nowhere to go, so they are
    // the card's to draw — the dialog that had no language at all when it opened.
    expect(
      ownTagLabels(["Language is Japanese", "Language is not censor"])
    ).toStrictEqual(["Language is not censor"]);
  });
});

/** The list's own tag row — everything outside the dialog */
function listRow(...texts: (string | null)[]): HTMLElement[] {
  document.body.innerHTML =
    '<div class="filter-tags">' +
    texts
      .map((text) =>
        text === null
          ? '<span class="tag-item"><br></span>'
          : `<span class="tag-item">${text}</span>`
      )
      .join("") +
    "</div>";
  return Array.from(document.querySelectorAll(".tag-item")) as HTMLElement[];
}

const textOf = (tag: Element) => tag.firstChild?.nodeValue;

describe("the list's tag row", () => {
  it("re-words this plugin's tags and leaves every other one alone", () => {
    const [ours, studio, similar, empty] = listRow(
      "plugin.mangaTools.language (custom field) is ja, en",
      "Studio is J-Model",
      "plugin.mangaTools.languageNotes (custom field) is x",
      null
    );

    relabelTags([conditionsOf("EQUALS", ["ja", "en"])]);

    expect(textOf(ours), "the language tag is re-worded").toBe(
      "Language is Japanese, English"
    );
    expect(textOf(studio), "another criterion's tag is untouched").toBe(
      "Studio is J-Model"
    );
    expect(
      textOf(similar),
      "a field whose name merely starts with the language field's is not ours"
    ).toBe("plugin.mangaTools.languageNotes (custom field) is x");
    expect(
      empty,
      "a tag with no text node is skipped, not crashed on"
    ).toBeTruthy();
  });

  it("recognises its own wording again, by the mark it left", () => {
    const [ours] = listRow("plugin.mangaTools.language (custom field) is ja");
    relabelTags([conditionsOf("EQUALS", ["ja"])]);
    expect(ours.getAttribute("data-manga-tools-language")).toBe(
      "Language is Japanese"
    );

    // A re-worded tag no longer opens with the raw field name, so the mark is
    // the only way to find it again on the next pass.
    relabelTags([conditionsOf("EQUALS", ["ja"])]);
    expect(textOf(ours)).toBe("Language is Japanese");
  });

  it("takes the labels in order, one per tag of ours", () => {
    const [studio, included, excluded] = listRow(
      "Studio is J-Model",
      "plugin.mangaTools.language (custom field) is ja",
      "plugin.mangaTools.language (custom field) is not ko"
    );

    relabelTags([
      conditionsOf("EQUALS", ["ja"]),
      conditionsOf("NOT_EQUALS", ["ko"]),
    ]);

    expect(textOf(included)).toBe("Language is Japanese");
    expect(
      textOf(excluded),
      "a filter with an exclusion is two tags, and the second takes the second label"
    ).toBe("Language is not Korean");
    expect(
      textOf(studio),
      "a tag in between that is not ours does not take a label"
    ).toBe("Studio is J-Model");
  });

  it("says nothing when there are no labels", () => {
    const [ours] = listRow("plugin.mangaTools.language (custom field) is ja");
    relabelTags([]);
    expect(textOf(ours)).toBe(
      "plugin.mangaTools.language (custom field) is ja"
    );
  });
});

describe("the dialog tag's remove button", () => {
  function dialogTag(text: string): HTMLElement {
    document.body.innerHTML = `<div class="edit-filter-dialog">
        <div class="filter-tags">
          <span class="tag-item">${text}<button>x</button></span>
        </div>
      </div>`;
    return document.querySelector(".tag-item button") as HTMLElement;
  }

  it("is recognised inside the dialog's own tag row", () => {
    const button = dialogTag("plugin.mangaTools.language (custom field) is ja");
    expect(tagRemoveTarget(button)).not.toBeNull();
  });

  it("is not what a click on the label is", () => {
    // The label is Stash's way into the card; only the ✗ takes the filter out.
    const button = dialogTag("plugin.mangaTools.language (custom field) is ja");
    expect(tagRemoveTarget(button.closest(".tag-item"))).toBeNull();
  });

  it("is not a tag outside the dialog, nor the criterion editor's own", () => {
    const button = dialogTag("plugin.mangaTools.language (custom field) is ja");
    expect(
      tagRemoveTarget(
        button.closest(".edit-filter-dialog")?.querySelector(".tag-item") ||
          null
      )
    ).toBeNull();

    // The editor's row is the dialog's working copy in another place: removing
    // there is Stash's own business, and the card reads the filter, not the editor.
    const button2 = dialogTag(
      "plugin.mangaTools.language (custom field) is ja"
    );
    (button2.closest(".tag-item") as HTMLElement).className =
      "tag-item criterion-list";
    expect(tagRemoveTarget(button2)).toBeNull();
  });

  it("is not another criterion's remove button", () => {
    const button = dialogTag("Studio is J-Model");
    expect(tagRemoveTarget(button)).toBeNull();
  });

  it("answers null to whatever a stray event hands it", () => {
    expect(tagRemoveTarget(null)).toBeNull();
    expect(tagRemoveTarget({} as never)).toBeNull();
  });
});
