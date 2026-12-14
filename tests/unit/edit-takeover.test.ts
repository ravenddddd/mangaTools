// @vitest-environment jsdom
/**
 * Which custom-field rows this plugin takes over, and which it gives back.
 *
 * Ported from the takeover half of `tests/sections/03-detail-edit.js`. The two
 * patches are halves of one answer — the edit form swallows the row Stash would
 * draw, and the details page lifts the key out of the map it hands to Stash — so
 * both are driven here, and they have to agree or one page says two things about
 * the same field.
 *
 * The patches are called the way Stash calls them: the props first, the original
 * component last. Where the patch uses hooks it is rendered through a host
 * component, because a hook outside a render is not a smaller test but a broken
 * one.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { patches } from "./fakes/plugin-api";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import "../../src/core/fields";
import "../../src/manage";
import { settings } from "../../src/core/settings";
import * as mtFields from "../../src/core/fields";

/** The registered patch for a target */
function patchFor(target: string) {
  const patch = patches.find(
    (entry) => entry.target === target && entry.order === "instead"
  );
  expect(patch, `an instead-patch on ${target}`).toBeTruthy();
  return patch?.fn as (props: unknown, Original: unknown) => unknown;
}

/** What the edit form's row patch does with one field */
function rowOf(
  props: { field?: string; value?: string; isNew?: boolean },
  Original: () => null = () => null
) {
  return patchFor("CustomFieldInput")(props, Original) as null | {
    type: unknown;
  };
}

/** The values the details page hands Stash, after this plugin's keys are lifted */
function givenBack(values: { [key: string]: string }) {
  const patch = patchFor("CustomFields");
  let seen: { [key: string]: string } | undefined;

  function Host(props: { values: { [key: string]: string } }) {
    const Original = (received: { values?: { [key: string]: string } }) => {
      seen = received.values;
      return null;
    };
    return patch(props, Original) as React.ReactElement;
  }

  const view = render(React.createElement(Host, { values }));
  view.unmount();
  return seen;
}

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  // A scene's page: there is no gallery id, so the panel and the toolbar stay
  // out of this test — the question is only which keys are handed to Stash.
  window.history.replaceState({}, "", "/scenes/5");
  settings.fields = true;
  settings.fieldLanguage = true;
  settings.fieldCensorship = true;
  settings.fieldTranslationGroup = true;
  settings.fieldOriginal = true;
  settings.showDisabledFields = false;
});

describe("the edit form's rows", () => {
  it("swallows the row for each of this plugin's fields", () => {
    expect(rowOf({ field: "plugin.mangaTools.language", value: "ja" })).toBe(
      null
    );
    expect(
      rowOf({ field: "plugin.mangaTools.censorship", value: "censored" }),
      "the second and third fields, not only the language one"
    ).toBe(null);
    expect(
      rowOf({ field: "plugin.mangaTools.Language", value: "ja" }),
      "field names are matched case-insensitively"
    ).toBe(null);
  });

  it("gives every other field straight back to Stash", () => {
    const Original = () => null;
    expect(
      rowOf({ field: "author", value: "x" }, Original)?.type,
      "a plugin that changed another field's row would be drawing it"
    ).toBe(Original);
  });

  it("passes the new-field row through, whatever it is called", () => {
    // The reader may be half-way through typing a name that will turn out to be
    // ours; swallowing the row would make it vanish mid-keystroke.
    expect(
      rowOf({ field: "plugin.mangaTools.language", isNew: true })
    ).not.toBe(null);
  });

  it("gives a disabled field's row back when the setting says so", () => {
    settings.showDisabledFields = true;
    settings.fieldLanguage = false;
    expect(
      rowOf({ field: "plugin.mangaTools.language", value: "zh-Hans" }),
      "this plugin draws nothing for an off field, so Stash's row is the only one there is"
    ).not.toBe(null);

    settings.fieldLanguage = true;
    expect(
      rowOf({ field: "plugin.mangaTools.language", value: "zh-Hans" }),
      "an enabled field is taken over whatever the switch says"
    ).toBe(null);
  });

  it("never gives the chapters row back, whatever is switched off", () => {
    settings.showDisabledFields = true;
    settings.fieldLanguage = false;
    settings.fieldOriginal = false;
    expect(
      rowOf({ field: mtFields.CHAPTER_FIELD_NAME, value: "{}" }),
      "its value is JSON, and a raw row for it is a blob in the form"
    ).toBe(null);
  });
});

describe("the details page's values", () => {
  it("lifts this plugin's keys out of what Stash is handed", () => {
    expect(
      givenBack({
        "plugin.mangaTools.language": "zh-Hant",
        "plugin.mangaTools.chapters": '{"v":1}',
        author: "x",
      }),
      "otherwise Stash draws a second, raw row for the same value"
    ).toStrictEqual({ author: "x" });
  });

  it("leaves a disabled field's key for Stash when the setting says so", () => {
    settings.showDisabledFields = true;
    settings.fieldLanguage = false;
    expect(
      givenBack({
        "plugin.mangaTools.language": "zh-Hant",
        "plugin.mangaTools.chapters": '{"v":1}',
        author: "x",
      })
    ).toStrictEqual({
      "plugin.mangaTools.language": "zh-Hant",
      author: "x",
    });
  });

  it("still lifts a capitalised key, and never the chapters one", () => {
    expect(
      givenBack({ "plugin.mangaTools.Language": "zh-Hant" }),
      "the name is matched case-insensitively, as it is in the field registry"
    ).toStrictEqual({});

    settings.showDisabledFields = true;
    settings.fieldLanguage = false;
    settings.fieldOriginal = false;
    expect(
      givenBack({ "plugin.mangaTools.chapters": '{"v":1}', author: "x" }),
      "the chapters key is this plugin's with every field off"
    ).toStrictEqual({ author: "x" });
  });

  it("hands another plugin's key back untouched", () => {
    expect(
      givenBack({ "plugin.otherThing.field": "x", author: "y" }),
      "a key this plugin does not own is not its row to take"
    ).toStrictEqual({ "plugin.otherThing.field": "x", author: "y" });
  });
});
