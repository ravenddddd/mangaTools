/**
 * The language catalogue: what a code normalises to, what name the platform
 * gives it, what the dropdown offers, and in what order.
 *
 * Ported from `tests/sections/01-languages.js`, which read the same functions
 * off the bundle's `window.MangaTools`; this imports the module itself. The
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
// `name()` falls back to the plugin's own catalogs for the one value it
// invented, and those are published on the namespace by the i18n module —
// loaded here for that side effect, as the bundle loads it for every page.
import "../../src/i18n";
import { NS } from "../../src/core/languages";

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
      expect(NS.normalize(input)).toBe(want);
    });
  }
});

describe("the locale handed to Intl.DisplayNames", () => {
  it("asks with Stash's locale first and English beside it", () => {
    // Given a locale on its own, an engine that does not know it resolves
    // against the browser's default silently — which would break "names follow
    // the Stash language" without anything failing.
    expect(NS.name("ja", "zh-CN")).toBe("日语");
    const last = displayNamesCalls[displayNamesCalls.length - 1];
    expect(last.locales).toEqual(["zh-CN", "en"]);
    expect(last.options.type).toBe("language");
  });

  it("follows the UI language", () => {
    expect(NS.name("ja", "ja-JP")).toBe("日本語");
    const last = displayNamesCalls[displayNamesCalls.length - 1];
    expect(last.locales).toEqual(["ja-JP", "en"]);
  });

  it("reuses one formatter per locale", () => {
    // The dropdown asks for every name on every render, so rebuilding per call
    // would construct fourteen of them per render.
    NS.name("ja", "zh-CN");
    const callsBefore = displayNamesCalls.length;
    NS.name("ja", "zh-CN");
    NS.name("zh-Hant", "zh-CN");
    NS.name("en", "zh-CN");
    expect(displayNamesCalls.length).toBe(callsBefore);
  });
});

describe("localised names", () => {
  it("uses the platform's name in the reader's own language", () => {
    expect(NS.name("ja", "zh-CN")).toBe("日语");
    expect(NS.name("ja", "zh-TW")).toBe("日文");
    expect(NS.name("ja", "en-US")).toBe("Japanese");
    expect(NS.name("ja", "ja-JP")).toBe("日本語");
    expect(NS.name("zh-Hant", "zh-CN")).toBe("繁体中文");
    expect(NS.name("ZH-HANS", "zh-CN")).toBe("简体中文");
    expect(NS.name("ja", "de-DE")).toBe("Japanisch");
  });

  it("never guesses a code it does not recognise", () => {
    expect(NS.name("chs", "zh-CN")).toBe("chs");
    expect(NS.name("klingon", "zh-CN")).toBe("klingon");
    // DisplayNames would happily name "chi" and "jpn" (ISO 639-2); those must
    // keep reading as unrecognised data.
    expect(NS.name("chi", "zh-CN")).toBe("chi");
    expect(NS.name("jpn", "ja-JP")).toBe("jpn");
  });

  it("falls back to English when there is no locale at all", () => {
    expect(NS.name("ja", "")).toBe("Japanese");
    expect(NS.name("ja")).toBe("Japanese");
  });
});

describe("degrading when the platform cannot help", () => {
  it("shows the code when the locale is rejected", () => {
    // A UI locale no earlier test has asked for, or the per-locale cache would
    // hand back a formatter that had already been built.
    intlState.displayNamesThrows = true;
    expect(NS.name("ja", "pl-PL")).toBe("ja");
    intlState.displayNamesThrows = false;
  });

  it("shows the code when there is no DisplayNames at all", () => {
    (Intl as unknown as { DisplayNames?: unknown }).DisplayNames = undefined;

    expect(NS.name("ja", "nl-NL")).toBe("ja");

    // The one exception: a code the engine cannot name is the code — except for
    // the value this plugin invented, which it has words of its own for. This
    // locale has not been asked for yet, so no cached formatter answers first.
    expect(NS.name(NS.NO_LANGUAGE, "fr-FR")).toBe("No language");
    // …and in a language this plugin has translated, that word is the
    // catalogue's. Asked of the lookup directly: `zh-CN` was used above, so the
    // per-locale formatter it built would answer before the catalogue could —
    // which is the branch this is about.
    expect(NS.stringFor("zh-CN", "mangaTools.language.noLanguage")).toBe(
      "无语言"
    );
    expect(NS.describe("zh-Hant", "nl-NL")?.name).toBe("zh-Hant");

    restoreFake();
    expect(typeof realDisplayNames).toBe("function");
  });
});

describe("describe: code, flag and name", () => {
  it("carries the canonical code, the flag and the name", () => {
    const d = NS.describe("zh-Hans", "zh-CN");
    expect({ c: d?.code, f: d?.flag, n: d?.name, k: d?.known }).toEqual({
      c: "zh-Hans",
      f: "cn",
      n: "简体中文",
      k: true,
    });
  });

  it("recognises a canonical code in the wrong case", () => {
    const d = NS.describe("ZH-HANS", "zh-CN");
    expect(d?.known).toBe(true);
    expect(d?.code).toBe("zh-Hans");
  });

  it("maps each language to a regional flag", () => {
    expect(NS.describe("ja", "zh-CN")?.flag).toBe("jp");
    expect(NS.describe("zh-Hant", "zh-CN")?.flag).toBe("tw");
    expect(NS.describe("ko", "zh-CN")?.flag).toBe("kr");
    expect(NS.describe("vi", "zh-CN")?.flag).toBe("vn");
  });

  it("treats former aliases and other notations as unknown", () => {
    for (const value of ["chs", "简体", "jp", "zh-TW", "中文"]) {
      const r = NS.describe(value, "zh-CN");
      expect(r?.known, value).toBe(false);
      expect(r?.flag, value).toBeNull();
      expect(r?.name, value).toBe(value);
    }
    const klingon = NS.describe("klingonish", "zh-CN");
    expect(klingon?.known).toBe(false);
    expect(klingon?.flag).toBeNull();
    expect(klingon?.name).toBe("klingonish");
  });

  it("has nothing to describe for an empty value", () => {
    expect(NS.describe("", "zh-CN")).toBeNull();
    expect(NS.describe(null, "zh-CN")).toBeNull();
  });

  it("names the one value that is not a place", () => {
    const none = NS.describe(NS.NO_LANGUAGE, "en-US");
    expect(none?.known).toBe(true);
    expect(none?.flag).toBeNull();
    expect(none?.name).toBe("No linguistic content");
    expect(NS.describe(NS.NO_LANGUAGE, "zh-CN")?.name).toBe("无语言内容");
  });

  it("recognises no-language without mistaking junk for it", () => {
    expect(NS.isNoLanguage(NS.NO_LANGUAGE)).toBe(true);
    expect(NS.isNoLanguage("ZXX")).toBe(true);
    expect(NS.isNoLanguage(" " + NS.NO_LANGUAGE + " ")).toBe(true);
    expect(NS.isNoLanguage("ja")).toBe(false);
    expect(NS.isNoLanguage("")).toBe(false);
    expect(NS.isNoLanguage(null)).toBe(false);
    expect(NS.isNoLanguage("klingonish")).toBe(false);
  });
});

describe("the table and the dropdown", () => {
  it("gives every language a flag, except the one that is not a place", () => {
    for (const code of Object.keys(NS.LANGUAGES)) {
      const entry = NS.LANGUAGES[code];
      if (NS.isNoLanguage(code)) {
        expect(entry.flag).toBeNull();
        continue;
      }
      expect(entry.flag, `${code} is missing a flag code`).toHaveLength(2);
    }
  });

  it("offers every language, once, with no-language last", () => {
    const offered = NS.languageOptions("en-US").map((o) => o.value);
    expect(offered[offered.length - 1]).toBe(NS.NO_LANGUAGE);
    expect(offered.slice().sort()).toEqual(Object.keys(NS.LANGUAGES).sort());
    expect(new Set(offered).size).toBe(offered.length);
  });

  it("orders by the displayed name, in the reader's collation", () => {
    // Read off the English names, where the sequence is verifiable by eye.
    expect(NS.languageOptions("en-US").map((o) => o.label)).toEqual([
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
    const zhOptions = NS.languageOptions("zh-CN");
    const zhLabels = zhOptions.slice(0, -1).map((o) => o.label);
    expect(zhOptions[zhOptions.length - 1].value).toBe(NS.NO_LANGUAGE);
    expect(zhLabels).toEqual(
      zhLabels.slice().sort(new Intl.Collator("zh-CN").compare)
    );

    // And the order follows the UI language, without changing what is offered.
    const enValues = NS.languageOptions("en-US").map((o) => o.value);
    expect(zhOptions.map((o) => o.value)).not.toEqual(enValues);
    expect(zhOptions.map((o) => o.value).sort()).toEqual(
      enValues.slice().sort()
    );
  });
});
