// @vitest-environment jsdom
/**
 * Translation-group names are free text, so keys such as "__proto__" and
 * "constructor" must count as ordinary groups without touching prototypes.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient, storeOf } from "./fakes/store";
import {
  FIELD_NAME,
  TRANSLATION_GROUP_FIELD_NAME,
  groupKey,
  usualLanguageFor,
  usualLanguagesOf,
} from "../../src/core/fields";
import { knownTranslationGroups } from "../../src/core/store";

const fields = (group: string, language: string) => ({
  [FIELD_NAME]: language,
  [TRANSLATION_GROUP_FIELD_NAME]: group,
});

beforeEach(() => {
  resetClient();
});

describe("prototype-named translation groups", () => {
  it("suggests each group's usual language without polluting prototypes", () => {
    const galleries = new Map<string, unknown>([
      ["1", fields("__proto__", "ja")],
      ["2", fields("__proto__", "ja")],
      ["3", fields("constructor", "en")],
    ]);

    const map = usualLanguagesOf(galleries);

    expect(Object.prototype).not.toHaveProperty("ja");
    expect(map[groupKey("__proto__")]).toStrictEqual({ code: "ja", count: 2 });
    expect(map[groupKey("constructor")]).toStrictEqual({
      code: "en",
      count: 1,
    });
    expect(usualLanguageFor(galleries, "__proto__")).toStrictEqual({
      code: "ja",
      count: 2,
    });
    expect(usualLanguageFor(galleries, "toString")).toBeNull();
  });

  it("lists prototype-named groups from the store", async () => {
    await storeOf([
      { id: "1", custom_fields: fields("__proto__", "ja") },
      { id: "2", custom_fields: fields("constructor", "en") },
    ]);

    const names = knownTranslationGroups();
    expect(names).toHaveLength(2);
    expect(names).toEqual(expect.arrayContaining(["__proto__", "constructor"]));
  });
});
