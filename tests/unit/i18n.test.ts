/**
 * The plugin's own strings, and which catalogue a Stash locale reads.
 *
 * The catalogues are named by Stash's own interface tags (`en-GB`, `zh-CN`,
 * `zh-TW`), so the reported tag *is* the key: there is no alias table and no
 * subtag-dropping, and every language this plugin has not been translated into
 * reads `en-GB` — the same role `en-GB` plays inside Stash itself.
 *
 * The interface locale is not the vocabulary of a gallery's language field: a
 * stored value is a canonical code (`zh-Hans`, `ja`), resolved by
 * `core/languages.ts`, and nothing here rewrites it.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  announceLocale,
  catalogFor,
  catalogs,
  getLocale,
  numbered,
  setIntlLibrary,
  setLocale,
  stringFor,
  subscribeLocale,
  t,
} from "../../src/i18n";

afterEach(() => {
  setLocale("en-GB");
  setIntlLibrary(null);
});

const KEYS = Object.keys(catalogs()["en-GB"]).sort();

describe("the catalogues", () => {
  it("are named by Stash's own tags, in one vocabulary with no aliases", () => {
    expect(Object.keys(catalogs()).sort()).toStrictEqual([
      "en-GB",
      "zh-CN",
      "zh-TW",
    ]);
  });

  it("carry every key the base catalogue has", () => {
    // A key missing from a translation is an id on screen; `stringFor` would
    // paper over it by reading English, which is why the parity is checked.
    for (const [tag, catalog] of Object.entries(catalogs())) {
      expect(Object.keys(catalog).sort(), tag).toStrictEqual(KEYS);
    }
  });
});

describe("which catalogue a locale reads", () => {
  it("is the tag itself when there is one", () => {
    expect(catalogFor("zh-CN")).toBe(catalogs()["zh-CN"]);
    expect(catalogFor("zh-TW")).toBe(catalogs()["zh-TW"]);
    expect(catalogFor("en-GB")).toBe(catalogs()["en-GB"]);
  });

  it("is English for every language without a catalogue", () => {
    // `en-US` is Stash's other English, and reads `en-GB` as it does inside
    // Stash; anything untranslated falls back the same way.
    for (const tag of ["en-US", "en", "ja-JP", "de-DE", "fr-FR", "", null]) {
      expect(catalogFor(tag as string), String(tag)).toBe(catalogs()["en-GB"]);
    }
  });

  it("does not read a script tag as a region one", () => {
    // `zh-Hans` / `zh-Hant` used to be the file names. They are the language
    // field's vocabulary, not an interface tag, and Stash never reports one.
    expect(catalogFor("zh-Hans")).toBe(catalogs()["en-GB"]);
    expect(catalogFor("zh-Hant")).toBe(catalogs()["en-GB"]);
  });

  it("tolerates an underscore separator", () => {
    expect(catalogFor("zh_TW")).toBe(catalogs()["zh-TW"]);
  });
});

describe("a string", () => {
  it("is read from the reader's catalogue", () => {
    expect(stringFor("zh-CN", "mangaTools.manga.isManga")).toBe("是否为漫画");
    expect(stringFor("zh-TW", "mangaTools.manga.isManga")).toBe("是否為漫畫");
    expect(stringFor("en-GB", "mangaTools.manga.isManga")).toBe("Is manga");
  });

  it("falls back to English, then to the id", () => {
    expect(
      stringFor("ja-JP", "mangaTools.filter.original.isOriginal"),
      "no Japanese catalogue: English rather than the id"
    ).toBe("Is the original");
    expect(
      stringFor("zh-CN", "mangaTools.no.such.id"),
      "an id no catalogue holds is shown as itself, which is how a typo is seen"
    ).toBe("mangaTools.no.such.id");
  });

  it("fills the one number token it has", () => {
    expect(numbered("en-GB", "mangaReader.chapterNumber", 6)).toBe("Chapter 6");
    expect(numbered("zh-CN", "mangaReader.chapterNumber", 6)).toBe("第 6 章");
    expect(
      numbered("ja-JP", "mangaReader.chapterNumber", 6),
      "an untranslated locale reads the English wording, number and all"
    ).toBe("Chapter 6");
  });
});

describe("the module locale", () => {
  it("is what t reads when no tag is passed", () => {
    setLocale("zh-CN");
    expect(getLocale()).toBe("zh-CN");
    expect(t("mangaTools.manga.isManga")).toBe("是否为漫画");
  });

  it("fills parameters, and the explicit tag wins over the module's", () => {
    setLocale("zh-CN");
    expect(t("mangaReader.chapterNumber", { n: 6 }, "en-GB")).toBe("Chapter 6");
    expect(t("mangaReader.chapterNumber", { n: 6 })).toBe("第 6 章");
  });

  it("announces the settled locale to subscribers", () => {
    const seen: string[] = [];
    const stop = subscribeLocale((locale) => seen.push(locale));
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

    expect(t("mangaTools.manga.isManga", undefined, "zh-CN")).toBe(
      "是否为漫画"
    );
  });
});
