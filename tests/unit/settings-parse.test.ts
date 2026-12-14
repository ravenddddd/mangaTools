// @vitest-environment jsdom
/**
 * The settings as stored: what the comma-separated list parses to, what the
 * booleans do with an absent or unreadable value, and which fields a surface may
 * draw.
 *
 * Ported from blocks 7b–7b2 of `tests/sections/02-settings.js`. All of it is
 * pure: it reads and writes the live namespace, and nothing here touches the
 * DOM or the server.
 */
import { beforeEach, describe, expect, it } from "vitest";
// The functions under test are published on the namespace by these two.
import "../../src/core/store";
import "../../src/core/fields";
import { settings } from "../../src/core/settings";
import * as mtLanguages from "../../src/core/languages";
import * as mtFields from "../../src/core/fields";
import * as mtSettings from "../../src/core/settings";

beforeEach(() => {
  settings.fields = true;
  settings.fieldLanguage = true;
  settings.fieldCensorship = true;
  settings.fieldTranslationGroup = true;
  settings.fieldOriginal = true;
});

describe("the enabled-languages setting", () => {
  it("reads an empty value as no restriction", () => {
    expect(mtLanguages.parseEnabledLanguages(null)).toBeNull();
    expect(mtLanguages.parseEnabledLanguages(undefined)).toBeNull();
    expect(mtLanguages.parseEnabledLanguages("")).toBeNull();
    expect(mtLanguages.parseEnabledLanguages("   ")).toBeNull();
  });

  it("splits on commas, canonicalises case, drops what it does not know", () => {
    expect(
      [...(mtLanguages.parseEnabledLanguages("ja,en,zh-Hans") || [])].sort()
    ).toStrictEqual(["en", "ja", "zh-Hans"]);
    expect(
      [
        ...(mtLanguages.parseEnabledLanguages("ja, JA, klingon, zh-Hans ") ||
          []),
      ].sort()
    ).toStrictEqual(["ja", "zh-Hans"]);
    expect(
      mtLanguages.parseEnabledLanguages("klingon"),
      "only unknown codes is no restriction, not an empty one"
    ).toBeNull();
  });

  it("writes by code, so the same selection is the same string", () => {
    expect(mtLanguages.serializeEnabledLanguages(["ja", "en"])).toBe("en,ja");
    expect(
      mtLanguages.serializeEnabledLanguages(new Set(["zh-Hans", "ja"]))
    ).toBe("ja,zh-Hans");
    expect(mtLanguages.serializeEnabledLanguages(["en", "ja"])).toBe(
      mtLanguages.serializeEnabledLanguages(["ja", "en"])
    );
    expect(mtLanguages.serializeEnabledLanguages([])).toBe("");
  });
});

describe("a boolean setting", () => {
  it("reads an absent value as its default", () => {
    expect(mtSettings.parseFlag(null, true)).toBe(true);
    expect(mtSettings.parseFlag(undefined, true)).toBe(true);
    expect(mtSettings.parseFlag("", true)).toBe(true);
  });

  it("reads a real boolean, and a hand-edited string", () => {
    expect(mtSettings.parseFlag(true, false)).toBe(true);
    expect(mtSettings.parseFlag(false, true)).toBe(false);
    expect(mtSettings.parseFlag("false", true)).toBe(false);
    expect(mtSettings.parseFlag("0", true)).toBe(false);
    expect(mtSettings.parseFlag(" TRUE ", false)).toBe(true);
  });

  it("falls back to the default on something it cannot read", () => {
    expect(mtSettings.parseFlag("nonsense", true)).toBe(true);
  });
});

describe("which fields are drawn", () => {
  it("a field's own switch is enough, and reaches only that field", () => {
    expect(mtFields.fieldShowing("language")).toBe(true);
    expect(mtFields.anyFieldShowing()).toBe(true);

    settings.fieldLanguage = false;
    expect(mtFields.fieldShowing("language")).toBe(false);
    expect(mtFields.fieldShowing("censorship")).toBe(true);
    expect(mtFields.anyFieldShowing()).toBe(true);
  });

  it("the master switch covers all four", () => {
    settings.fieldLanguage = false;
    settings.fieldCensorship = false;
    settings.fieldTranslationGroup = false;
    settings.fieldOriginal = false;
    expect(mtFields.anyFieldShowing()).toBe(false);

    settings.fieldLanguage = true;
    settings.fields = false;
    expect(mtFields.fieldShowing("language")).toBe(false);
    expect(mtFields.anyFieldShowing()).toBe(false);

    // Hiding is not writing: turning it back on gives the field back.
    settings.fields = true;
    expect(mtFields.fieldShowing("language")).toBe(true);
  });

  it("a hidden field is still this plugin's", () => {
    // Owned and drawn are different questions: a field nobody is showing still
    // has to be recognised, or a gallery's JSON would read as somebody else's.
    settings.fieldLanguage = false;
    expect(mtFields.ownField("plugin.mangaTools.language")).toBe(
      mtFields.FIELD_NAME
    );
  });
});
