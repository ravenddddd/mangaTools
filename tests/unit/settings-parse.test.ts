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
import { NS } from "../../src/core/languages";
// The functions under test are published on the namespace by these two.
import "../../src/core/store";
import "../../src/core/fields";

beforeEach(() => {
  NS.fields = true;
  NS.fieldLanguage = true;
  NS.fieldCensorship = true;
  NS.fieldTranslationGroup = true;
  NS.fieldOriginal = true;
});

describe("the enabled-languages setting", () => {
  it("reads an empty value as no restriction", () => {
    expect(NS.parseEnabledLanguages(null)).toBeNull();
    expect(NS.parseEnabledLanguages(undefined)).toBeNull();
    expect(NS.parseEnabledLanguages("")).toBeNull();
    expect(NS.parseEnabledLanguages("   ")).toBeNull();
  });

  it("splits on commas, canonicalises case, drops what it does not know", () => {
    expect(
      [...(NS.parseEnabledLanguages("ja,en,zh-Hans") || [])].sort()
    ).toStrictEqual(["en", "ja", "zh-Hans"]);
    expect(
      [...(NS.parseEnabledLanguages("ja, JA, klingon, zh-Hans ") || [])].sort()
    ).toStrictEqual(["ja", "zh-Hans"]);
    expect(
      NS.parseEnabledLanguages("klingon"),
      "only unknown codes is no restriction, not an empty one"
    ).toBeNull();
  });

  it("writes by code, so the same selection is the same string", () => {
    expect(NS.serializeEnabledLanguages(["ja", "en"])).toBe("en,ja");
    expect(NS.serializeEnabledLanguages(new Set(["zh-Hans", "ja"]))).toBe(
      "ja,zh-Hans"
    );
    expect(NS.serializeEnabledLanguages(["en", "ja"])).toBe(
      NS.serializeEnabledLanguages(["ja", "en"])
    );
    expect(NS.serializeEnabledLanguages([])).toBe("");
  });
});

describe("a boolean setting", () => {
  it("reads an absent value as its default", () => {
    expect(NS.parseFlag(null, true)).toBe(true);
    expect(NS.parseFlag(undefined, true)).toBe(true);
    expect(NS.parseFlag("", true)).toBe(true);
  });

  it("reads a real boolean, and a hand-edited string", () => {
    expect(NS.parseFlag(true, false)).toBe(true);
    expect(NS.parseFlag(false, true)).toBe(false);
    expect(NS.parseFlag("false", true)).toBe(false);
    expect(NS.parseFlag("0", true)).toBe(false);
    expect(NS.parseFlag(" TRUE ", false)).toBe(true);
  });

  it("falls back to the default on something it cannot read", () => {
    expect(NS.parseFlag("nonsense", true)).toBe(true);
  });
});

describe("which fields are drawn", () => {
  it("a field's own switch is enough, and reaches only that field", () => {
    expect(NS.fieldShowing("language")).toBe(true);
    expect(NS.anyFieldShowing()).toBe(true);

    NS.fieldLanguage = false;
    expect(NS.fieldShowing("language")).toBe(false);
    expect(NS.fieldShowing("censorship")).toBe(true);
    expect(NS.anyFieldShowing()).toBe(true);
  });

  it("the master switch covers all four", () => {
    NS.fieldLanguage = false;
    NS.fieldCensorship = false;
    NS.fieldTranslationGroup = false;
    NS.fieldOriginal = false;
    expect(NS.anyFieldShowing()).toBe(false);

    NS.fieldLanguage = true;
    NS.fields = false;
    expect(NS.fieldShowing("language")).toBe(false);
    expect(NS.anyFieldShowing()).toBe(false);

    // Hiding is not writing: turning it back on gives the field back.
    NS.fields = true;
    expect(NS.fieldShowing("language")).toBe(true);
  });

  it("a hidden field is still this plugin's", () => {
    // Owned and drawn are different questions: a field nobody is showing still
    // has to be recognised, or a gallery's JSON would read as somebody else's.
    NS.fieldLanguage = false;
    expect(NS.ownField("plugin.mangaTools.language")).toBe(NS.FIELD_NAME);
  });
});
