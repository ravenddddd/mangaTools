/**
 * The language catalogue: what a code normalises to, what name the platform
 * gives it, what the dropdown offers, and in what order.
 *
 * Ported from `tests/sections/01-languages.js`, which read the same functions
 * from the module directly. The
 * fakes import comes first on purpose — it installs the `Intl.DisplayNames`
 * stub before `core/languages` runs.
 */
import { describe, expect, it } from "vitest";
import {
  displayNamesCalls,
  intlState,
  realDisplayNames,
  restoreFake,
} from "./fakes/intl";
import {
  LANGUAGES,
  NO_LANGUAGE,
  collatorFor,
  describe as describeLanguage,
  isNoLanguage,
  languageOptions,
  localeName,
  name,
  normalize,
} from "../../src/core/fields/languages";
import { t } from "../../src/i18n/index";

describe("locale formatter caches", () => {
  it("does not treat inherited object keys as cached locales", () => {
    const collator = collatorFor("constructor");
    expect(typeof collator.compare).toBe("function");
    expect(typeof localeName("toString")).toBe("string");
  });
});

describe("normalisation", () => {
  // Values are only ever written by this plugin's own dropdown, so only letter
  // case and surrounding whitespace are tolerated. Anything else is returned
  // unchanged and described as unknown (a grey "unrecognised" chip).
  const cases: [unknown, string][] = [
    ["zh-Hans", "zh-Hans"],
    ["zh-Hant", "zh-Hant"],
    ["ja", "ja"],
    ["en", "en"],
    ["ZH-HANS", "zh-Hans"],
    ["Zh-Hant", "zh-Hant"],
    ["  en  ", "en"],
    ["\tja\n", "ja"],
    ["chs", "chs"],
    ["简体", "简体"],
    ["jp", "jp"],
    ["zh-TW", "zh-TW"],
    ["中文", "中文"],
    ["chi", "chi"],
    ["klingon", "klingon"],
    ["zh", "zh"],
    ["", ""],
    [null, ""],
    [undefined, ""],
  ];

  for (const [input, want] of cases) {
    it(`normalize(${JSON.stringify(input)}) === ${JSON.stringify(want)}`, () => {
      expect(normalize(input)).toBe(want);
    });
  }
});

describe("the locale handed to Intl.DisplayNames", () => {
  it("asks with Stash's locale first and English beside it", () => {
    // Given a locale on its own, an engine that does not know it resolves
    // against the browser's default silently — which would break "names follow
    // the Stash language" without anything failing.
    expect(name("ja", "zh-CN")).toBe("日语");
    const last = displayNamesCalls[displayNamesCalls.length - 1];
    expect(last.locales).toEqual(["zh-CN", "en"]);
    expect(last.options.type).toBe("language");
  });

  it("follows the UI language", () => {
    expect(name("ja", "ja-JP")).toBe("日本語");
    const last = displayNamesCalls[displayNamesCalls.length - 1];
    expect(last.locales).toEqual(["ja-JP", "en"]);
  });

  it("reuses one formatter per locale", () => {
    // The dropdown asks for every name on every render, so rebuilding per call
    // would construct fourteen of them per render.
    name("ja", "zh-CN");
    const callsBefore = displayNamesCalls.length;
    name("ja", "zh-CN");
    name("zh-Hant", "zh-CN");
    name("en", "zh-CN");
    expect(displayNamesCalls.length).toBe(callsBefore);
  });
});

describe("localised names", () => {
  it("uses the platform's name in the reader's own language", () => {
    expect(name("ja", "zh-CN")).toBe("日语");
    expect(name("ja", "zh-TW")).toBe("日文");
    expect(name("ja", "en-US")).toBe("Japanese");
    expect(name("ja", "ja-JP")).toBe("日本語");
    expect(name("zh-Hant", "zh-CN")).toBe("繁体中文");
    expect(name("ZH-HANS", "zh-CN")).toBe("简体中文");
    expect(name("ja", "de-DE")).toBe("Japanisch");
  });

  it("never guesses a code it does not recognise", () => {
    expect(name("chs", "zh-CN")).toBe("chs");
    expect(name("klingon", "zh-CN")).toBe("klingon");
    // DisplayNames would happily name "chi" and "jpn" (ISO 639-2); those must
    // keep reading as unrecognised data.
    expect(name("chi", "zh-CN")).toBe("chi");
    expect(name("jpn", "ja-JP")).toBe("jpn");
  });

  it("falls back to English when there is no locale at all", () => {
    expect(name("ja", "")).toBe("Japanese");
    expect(name("ja")).toBe("Japanese");
  });
});

describe("degrading when the platform cannot help", () => {
  it("shows the code when the locale is rejected", () => {
    // A UI locale no earlier test has asked for, or the per-locale cache would
    // hand back a formatter that had already been built.
    intlState.displayNamesThrows = true;
    expect(name("ja", "pl-PL")).toBe("ja");
    intlState.displayNamesThrows = false;
  });

  it("shows the code when there is no DisplayNames at all", () => {
    (Intl as unknown as { DisplayNames?: unknown }).DisplayNames = undefined;

    expect(name("ja", "nl-NL")).toBe("ja");

    // The one exception: a code the engine cannot name is the code — except for
    // the value this plugin invented, which it has words of its own for. This
    // locale has not been asked for yet, so no cached formatter answers first.
    expect(name(NO_LANGUAGE, "fr-FR")).toBe("No language");
    // …and in a language this plugin has translated, that word is the
    // catalogue's. Asked of the lookup directly: `zh-CN` was used above, so the
    // per-locale formatter it built would answer before the catalogue could —
    // which is the branch this is about.
    expect(t("mangaTools.fields.language.noLanguage", undefined, "zh-CN")).toBe(
      "无语言"
    );
    expect(describeLanguage("zh-Hant", "nl-NL")?.name).toBe("zh-Hant");

    restoreFake();
    expect(typeof realDisplayNames).toBe("function");
  });
});

describe("describe: code, flag and name", () => {
  it("carries the canonical code, the flag and the name", () => {
    const d = describeLanguage("zh-Hans", "zh-CN");
    expect({ c: d?.code, f: d?.flag, n: d?.name, k: d?.known }).toEqual({
      c: "zh-Hans",
      f: "cn",
      n: "简体中文",
      k: true,
    });
  });

  it("recognises a canonical code in the wrong case", () => {
    const d = describeLanguage("ZH-HANS", "zh-CN");
    expect(d?.known).toBe(true);
    expect(d?.code).toBe("zh-Hans");
  });

  it("maps each language to a regional flag", () => {
    expect(describeLanguage("ja", "zh-CN")?.flag).toBe("jp");
    expect(describeLanguage("zh-Hant", "zh-CN")?.flag).toBe("tw");
    expect(describeLanguage("ko", "zh-CN")?.flag).toBe("kr");
    expect(describeLanguage("vi", "zh-CN")?.flag).toBe("vn");
  });

  it("treats former aliases and other notations as unknown", () => {
    for (const value of ["chs", "简体", "jp", "zh-TW", "中文"]) {
      const r = describeLanguage(value, "zh-CN");
      expect(r?.known, value).toBe(false);
      expect(r?.flag, value).toBeNull();
      expect(r?.name, value).toBe(value);
    }
    const klingon = describeLanguage("klingonish", "zh-CN");
    expect(klingon?.known).toBe(false);
    expect(klingon?.flag).toBeNull();
    expect(klingon?.name).toBe("klingonish");
  });

  it("has nothing to describe for an empty value", () => {
    expect(describeLanguage("", "zh-CN")).toBeNull();
    expect(describeLanguage(null, "zh-CN")).toBeNull();
  });

  it("names the one value that is not a place", () => {
    const none = describeLanguage(NO_LANGUAGE, "en-US");
    expect(none?.known).toBe(true);
    expect(none?.flag).toBeNull();
    expect(none?.name).toBe("No linguistic content");
    expect(describeLanguage(NO_LANGUAGE, "zh-CN")?.name).toBe("无语言内容");
  });

  it("recognises no-language without mistaking junk for it", () => {
    expect(isNoLanguage(NO_LANGUAGE)).toBe(true);
    expect(isNoLanguage("ZXX")).toBe(true);
    expect(isNoLanguage(" " + NO_LANGUAGE + " ")).toBe(true);
    expect(isNoLanguage("ja")).toBe(false);
    expect(isNoLanguage("")).toBe(false);
    expect(isNoLanguage(null)).toBe(false);
    expect(isNoLanguage("klingonish")).toBe(false);
  });
});

describe("the table and the dropdown", () => {
  it("gives every language a flag, except the one that is not a place", () => {
    for (const code of Object.keys(LANGUAGES)) {
      const entry = LANGUAGES[code];
      if (isNoLanguage(code)) {
        expect(entry.flag).toBeNull();
        continue;
      }
      expect(entry.flag, `${code} is missing a flag code`).toHaveLength(2);
    }
  });

  it("offers every language, once, with no-language last", () => {
    const offered = languageOptions("en-US").map((o) => o.value);
    expect(offered[offered.length - 1]).toBe(NO_LANGUAGE);
    expect(offered.slice().sort()).toEqual(Object.keys(LANGUAGES).sort());
    expect(new Set(offered).size).toBe(offered.length);
  });

  it("orders by the displayed name, in the reader's collation", () => {
    // Read off the English names, where the sequence is verifiable by eye.
    expect(languageOptions("en-US").map((o) => o.label)).toEqual([
      "English",
      "French",
      "German",
      "Indonesian",
      "Italian",
      "Japanese",
      "Korean",
      "Portuguese",
      "Russian",
      "Simplified Chinese",
      "Spanish",
      "Thai",
      "Traditional Chinese",
      "Vietnamese",
      "No linguistic content",
    ]);

    // Collated, not code-point order: for Chinese the two genuinely disagree,
    // so this fails if the collator is ever dropped for a plain .sort().
    const zhOptions = languageOptions("zh-CN");
    const zhLabels = zhOptions.slice(0, -1).map((o) => o.label);
    expect(zhOptions[zhOptions.length - 1].value).toBe(NO_LANGUAGE);
    expect(zhLabels).toEqual(
      zhLabels.slice().sort(new Intl.Collator("zh-CN").compare)
    );

    // And the order follows the UI language, without changing what is offered.
    const enValues = languageOptions("en-US").map((o) => o.value);
    expect(zhOptions.map((o) => o.value)).not.toEqual(enValues);
    expect(zhOptions.map((o) => o.value).sort()).toEqual(
      enValues.slice().sort()
    );
  });
});
