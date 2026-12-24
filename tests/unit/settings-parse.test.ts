// @vitest-environment jsdom
/**
 * The settings as stored: what the comma-separated list parses to, what the
 * booleans do with an absent or unreadable value, and which fields a surface may
 * draw.
 *
 * Ported from blocks 7b–7b2 of `tests/sections/02-settings.js`. All of it is
 * pure: it reads and writes the live settings object, and nothing here touches
 * the DOM or the server.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { settings } from "../../src/core/settings";
import {
  parseEnabledLanguages,
  serializeEnabledLanguages,
} from "../../src/core/fields/languages";
import {
  FIELD_NAME,
  MANGA_FIELD_NAME,
  OWN_FIELD_NAMES,
  allFieldsToClear,
  anyFieldShowing,
  fieldShowing,
  ownField,
} from "../../src/core/fields";
import { parseFlag, parseReaderTakeover } from "../../src/core/settings";

beforeEach(() => {
  settings.fields = true;
  settings.fieldLanguage = true;
  settings.fieldCensorship = true;
  settings.fieldTranslationGroup = true;
  settings.fieldOriginal = true;
});

describe("clearing fields for an unknown gallery", () => {
  it("removes every own field when the setting says so", () => {
    settings.deleteOnUnmark = true;
    expect(allFieldsToClear().sort()).toStrictEqual(
      [...OWN_FIELD_NAMES].sort()
    );
  });

  it("removes only the mark when the setting keeps values", () => {
    settings.deleteOnUnmark = false;
    expect(allFieldsToClear()).toStrictEqual([MANGA_FIELD_NAME]);
  });
});

describe("the enabled-languages setting", () => {
  it("reads an empty value as no restriction", () => {
    expect(parseEnabledLanguages(null)).toBeNull();
    expect(parseEnabledLanguages(undefined)).toBeNull();
    expect(parseEnabledLanguages("")).toBeNull();
    expect(parseEnabledLanguages("   ")).toBeNull();
  });

  it("splits on commas, canonicalises case, drops what it does not know", () => {
    expect(
      [...(parseEnabledLanguages("ja,en,zh-Hans") || [])].sort()
    ).toStrictEqual(["en", "ja", "zh-Hans"]);
    expect(
      [...(parseEnabledLanguages("ja, JA, klingon, zh-Hans ") || [])].sort()
    ).toStrictEqual(["ja", "zh-Hans"]);
    expect(
      parseEnabledLanguages("klingon"),
      "only unknown codes is no restriction, not an empty one"
    ).toBeNull();
  });

  it("writes by code, so the same selection is the same string", () => {
    expect(serializeEnabledLanguages(["ja", "en"])).toBe("en,ja");
    expect(serializeEnabledLanguages(new Set(["zh-Hans", "ja"]))).toBe(
      "ja,zh-Hans"
    );
    expect(serializeEnabledLanguages(["en", "ja"])).toBe(
      serializeEnabledLanguages(["ja", "en"])
    );
    expect(serializeEnabledLanguages([])).toBe("");
  });
});

describe("the reader takeover setting", () => {
  it("reads the three scopes", () => {
    expect(parseReaderTakeover("off")).toBe("off");
    expect(parseReaderTakeover("manga")).toBe("manga");
    expect(parseReaderTakeover("all")).toBe("all");
    expect(parseReaderTakeover(null)).toBe("manga");
    expect(parseReaderTakeover("sideways")).toBe("manga");
  });

  it("maps the old boolean values onto the new scopes", () => {
    expect(parseReaderTakeover(true)).toBe("manga");
    expect(parseReaderTakeover("true")).toBe("manga");
    expect(parseReaderTakeover(false)).toBe("off");
    expect(parseReaderTakeover("false")).toBe("off");
    expect(parseReaderTakeover("0")).toBe("off");
  });
});

describe("a boolean setting", () => {
  it("reads an absent value as its default", () => {
    expect(parseFlag(null, true)).toBe(true);
    expect(parseFlag(undefined, true)).toBe(true);
    expect(parseFlag("", true)).toBe(true);
  });

  it("reads a real boolean, and a hand-edited string", () => {
    expect(parseFlag(true, false)).toBe(true);
    expect(parseFlag(false, true)).toBe(false);
    expect(parseFlag("false", true)).toBe(false);
    expect(parseFlag("0", true)).toBe(false);
    expect(parseFlag(" TRUE ", false)).toBe(true);
  });

  it("falls back to the default on something it cannot read", () => {
    expect(parseFlag("nonsense", true)).toBe(true);
  });
});

describe("which fields are drawn", () => {
  it("a field's own switch is enough, and reaches only that field", () => {
    expect(fieldShowing("language")).toBe(true);
    expect(anyFieldShowing()).toBe(true);

    settings.fieldLanguage = false;
    expect(fieldShowing("language")).toBe(false);
    expect(fieldShowing("censorship")).toBe(true);
    expect(anyFieldShowing()).toBe(true);
  });

  it("the master switch covers all four", () => {
    settings.fieldLanguage = false;
    settings.fieldCensorship = false;
    settings.fieldTranslationGroup = false;
    settings.fieldOriginal = false;
    expect(anyFieldShowing()).toBe(false);

    settings.fieldLanguage = true;
    settings.fields = false;
    expect(fieldShowing("language")).toBe(false);
    expect(anyFieldShowing()).toBe(false);

    // Hiding is not writing: turning it back on gives the field back.
    settings.fields = true;
    expect(fieldShowing("language")).toBe(true);
  });

  it("a hidden field is still this plugin's", () => {
    // Owned and drawn are different questions: a field nobody is showing still
    // has to be recognised, or a gallery's JSON would read as somebody else's.
    settings.fieldLanguage = false;
    expect(ownField("plugin.mangaTools.language")).toBe(FIELD_NAME);
  });
});
