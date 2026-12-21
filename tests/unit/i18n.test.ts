/**
 * The plugin's own strings, and which catalogue a Stash locale reads.
 *
 * The catalogues are named by Stash's own interface tags, so the reported tag
 * *is* the key: there is no alias table and no subtag-dropping, and every
 * language this plugin has not been translated into reads `en-GB` — the same
 * role `en-GB` plays inside Stash itself.
 *
 * The interface locale is not the vocabulary of a gallery's language field: a
 * stored value is a canonical code (`zh-Hans`, `ja`), resolved by
 * `core/languages.ts`, and nothing here rewrites it.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  announceLocale,
  canonicalLocale,
  getLocale,
  resolveLocale,
  setIntlLibrary,
  setLocale,
  setLocaleOverride,
  subscribeLocale,
  t,
} from "../../src/i18n";
import { CATALOGS } from "../../src/i18n/locales";

afterEach(() => {
  setLocaleOverride(null);
  setLocale("en-GB");
  setIntlLibrary(null);
});

const KEYS = Object.keys(CATALOGS["en-GB"]).sort();

/** Every native catalog id the source refers to, directly or from a table. */
function nativeIdsUsed(): string[] {
  const ids = new Set<string>();
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(file);
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        const text = readFileSync(file, "utf8");
        for (const match of text.matchAll(/"native\.([^"]+)"/g)) {
          ids.add(match[1]);
        }
        // Copied Stash components pass bare ids to useIntl(), which resolves
        // them under the native prefix.
        if (file.includes(path.join("native", "components"))) {
          for (const match of text.matchAll(/\bid:\s*"([^"]+)"/g)) {
            ids.add(match[1]);
          }
        }
      }
    }
  };
  walk(path.join(process.cwd(), "src"));
  return [...ids].sort();
}

describe("the catalogues", () => {
  it("lists every catalog file by Stash's own tag", () => {
    const files = readdirSync(path.join(process.cwd(), "src/i18n/locales"))
      .filter((file) => file.endsWith(".jsonc"))
      .map((file) => file.replace(/\.jsonc$/, ""))
      .sort();
    expect(Object.keys(CATALOGS).sort()).toStrictEqual(files);
  });

  it("carry every key the base catalogue has", () => {
    // A key missing from a translation is an id on screen; `t` would paper over
    // it by reading English, which is why the parity is checked.
    for (const [tag, catalog] of Object.entries(CATALOGS)) {
      expect(Object.keys(catalog).sort(), tag).toStrictEqual(KEYS);
      for (const [key, value] of Object.entries(catalog)) {
        expect(typeof value, `${tag}:${key}`).toBe("string");
        expect(value.trim(), `${tag}:${key}`).not.toBe("");
      }
    }
  });
});

describe("which catalogue a locale reads", () => {
  it("is the tag itself when there is one", () => {
    expect(resolveLocale("zh-CN")).toBe("zh-CN");
    expect(resolveLocale("zh-TW")).toBe("zh-TW");
    expect(resolveLocale("en-GB")).toBe("en-GB");
  });

  it("is English for every language without a catalogue", () => {
    // `en-US` is Stash's other English, and reads `en-GB` as it does inside
    // Stash; anything untranslated falls back the same way.
    for (const tag of ["en-US", "en", "ja-JP", "de-DE", "fr-FR", "", null]) {
      expect(resolveLocale(tag as string), String(tag)).toBe("en-GB");
    }
  });

  it("does not read a script tag as a region one", () => {
    // `zh-Hans` / `zh-Hant` used to be the file names. They are the language
    // field's vocabulary, not an interface tag, and Stash never reports one.
    expect(resolveLocale("zh-Hans")).toBe("en-GB");
    expect(resolveLocale("zh-Hant")).toBe("en-GB");
  });

  it("tolerates case, surrounding space and underscore separators", () => {
    expect(resolveLocale("zh_TW")).toBe("zh-TW");
    expect(resolveLocale(" ZH-tw ")).toBe("zh-TW");
  });

  it("does not read inherited object keys as locales", () => {
    expect(resolveLocale("constructor")).toBe("en-GB");
    expect(resolveLocale("toString")).toBe("en-GB");
  });
});

describe("the plugin locale override", () => {
  it("overrides Stash's locale until cleared", () => {
    setLocale("zh-CN");
    setLocaleOverride("en-GB");
    expect(getLocale()).toBe("en-GB");
    expect(t("mangaTools.fields.manga.isManga")).toBe("Is manga");

    setLocaleOverride(null);
    expect(getLocale()).toBe("zh-CN");
    expect(t("mangaTools.fields.manga.isManga")).toBe("是否为漫画");
  });

  it("announces its changes to subscribers", () => {
    const seen: string[] = [];
    const stop = subscribeLocale(() => seen.push(getLocale()));
    setLocaleOverride("zh-TW");
    setLocaleOverride(null);
    stop();
    expect(seen).toStrictEqual(["zh-TW", "en-GB"]);
  });

  it("accepts only catalog codes", () => {
    expect(canonicalLocale("zh_TW")).toBe("zh-TW");
    expect(canonicalLocale("fr-FR")).toBeNull();
    expect(canonicalLocale("")).toBeNull();
  });
});

describe("a string", () => {
  it("is read from the reader's catalogue", () => {
    expect(t("mangaTools.fields.manga.isManga", undefined, "zh-CN")).toBe(
      "是否为漫画"
    );
    expect(t("mangaTools.fields.manga.isManga", undefined, "zh-TW")).toBe(
      "是否為漫畫"
    );
    expect(t("mangaTools.fields.manga.isManga", undefined, "en-GB")).toBe(
      "Is manga"
    );
  });

  it("falls back to English, then to the id", () => {
    expect(
      t("mangaTools.fields.original.isOriginal", undefined, "ja-JP"),
      "no Japanese catalogue: English rather than the id"
    ).toBe("Is the original");
    expect(
      t("mangaTools.no.such.id", undefined, "zh-CN"),
      "an id no catalogue holds is shown as itself, which is how a typo is seen"
    ).toBe("mangaTools.no.such.id");
  });

  it("fills parameters", () => {
    expect(t("mangaTools.chapters.number", { n: 6 }, "en-GB")).toBe(
      "Chapter 6"
    );
    expect(t("mangaTools.chapters.number", { n: 6 }, "zh-CN")).toBe("第 6 章");
    expect(
      t("mangaTools.chapters.number", { n: 6 }, "ja-JP"),
      "an untranslated locale reads the English wording, number and all"
    ).toBe("Chapter 6");
  });
});

describe("the module locale", () => {
  it("is what t reads when no tag is passed", () => {
    setLocale("zh-CN");
    expect(getLocale()).toBe("zh-CN");
    expect(t("mangaTools.fields.manga.isManga")).toBe("是否为漫画");
  });

  it("fills parameters, and the explicit tag wins over the module's", () => {
    setLocale("zh-CN");
    expect(t("mangaTools.chapters.number", { n: 6 }, "en-GB")).toBe(
      "Chapter 6"
    );
    expect(t("mangaTools.chapters.number", { n: 6 })).toBe("第 6 章");
  });

  it("announces the settled locale to subscribers", () => {
    const seen: string[] = [];
    const stop = subscribeLocale(() => seen.push(getLocale()));
    setLocale("zh-TW");
    announceLocale();
    stop();
    expect(seen).toStrictEqual(["zh-TW"]);
  });
});

describe("react-intl", () => {
  it("formats through Stash's createIntl when it is available", () => {
    let asked = "";
    const calls: string[] = [];
    setIntlLibrary({
      createIntl(config) {
        asked = config.locale;
        return {
          formatMessage(descriptor, values) {
            calls.push(descriptor.id);
            return `${descriptor.id}:${String(values?.n)}`;
          },
        };
      },
    });

    expect(t("some.key", { n: 2 }, "zh-CN")).toBe("some.key:2");
    expect(asked).toBe("zh-CN");
    expect(calls).toStrictEqual(["some.key"]);
  });

  it("falls back to the catalog when a message cannot be formatted", () => {
    setIntlLibrary({
      createIntl: () => ({
        formatMessage() {
          throw new Error("malformed");
        },
      }),
    });

    expect(t("mangaTools.fields.manga.isManga", undefined, "zh-CN")).toBe(
      "是否为漫画"
    );
  });
});

describe("a native message", () => {
  it("follows the plugin locale through the synced native catalogs", () => {
    setLocale("zh-CN");
    expect(t("native.true")).toBe("是");
    expect(
      t("native.criterion_modifier.format_string", {
        criterion: "语言",
        modifierString: "是",
        valueString: "日语",
      })
    ).toBe("语言是日语");

    setLocaleOverride("en-GB");
    expect(t("native.criterion_modifier.equals")).toBe("is");
  });

  it("leaves an unknown native key visible", () => {
    expect(t("native.missing.id")).toBe("native.missing.id");
  });

  it("matches the synced native catalog both ways", () => {
    const used = nativeIdsUsed().map((id) => "native." + id);
    const synced = Object.keys(CATALOGS["en-GB"])
      .filter((key) => key.startsWith("native."))
      .sort();
    expect(
      used.length,
      "the scan finds the source's native ids"
    ).toBeGreaterThan(0);
    expect(synced).toStrictEqual(used);
  });
});
