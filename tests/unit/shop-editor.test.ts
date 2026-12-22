// @vitest-environment jsdom
/**
 * The shop editor's rules: what a row says is wrong, and what a shop without an
 * icon shows instead.
 *
 * Ported from `tests/sections/11-shops.js`. The model's own rules (domains, names,
 * patterns) are pinned in `shop-model.test.ts`; these are the editor's — the words
 * a row is marked with, and the block drawn when there is no icon to draw.
 */
import { describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { shopLetter } from "../../src/features/shops/shops";
import type { Shop } from "../../src/features/shops/shop-model";
import { issuesOf } from "../../src/features/shops/shop-draft";

const shop = (name: string, icon = ""): Shop => ({
  name,
  icon,
  domains: ["example.test"],
  regexes: [],
});

describe("a shop without an icon", () => {
  it("shows its first letter, in a colour derived from the name", () => {
    expect(
      shopLetter(shop("Example", "data:image/png;base64,AA==")),
      "a legacy data URI is not drawn, so the letter stands in"
    ).not.toBeNull();

    const letter = shopLetter(shop("Example"));
    expect(letter?.letter).toBe("E");
    expect(letter?.color).toMatch(/^hsl\(\d+, 45%, 38%\)$/);
    expect(
      shopLetter(shop("Example")),
      "the same name is the same block"
    ).toStrictEqual(letter);
    expect(shopLetter(shop("Another"))?.color).not.toBe(letter?.color);
    expect(
      shopLetter(shop("虎穴"))?.letter,
      "a non-Latin name keeps its own first character"
    ).toBe("虎");
    expect(
      shopLetter(shop("   ")),
      "a shop with no name has nothing to show"
    ).toBeNull();
  });
});

describe("a row's issues", () => {
  const issues = (shops: Shop[], index: number) => issuesOf(shops, index, "en");

  it("names a missing name, no domains and a pattern that will not compile", () => {
    const broken = [
      { name: "", icon: "", domains: [], regexes: ["([a-z"] },
      { name: "Two", icon: "", domains: ["one.test"], regexes: [] },
    ] as Shop[];
    const found = issues(broken, 0);
    expect(found.name).toMatch(/required/);
    expect(found.domains).toMatch(/At least one domain/);
    expect(found.regexAt[0]).toMatch(/regular expression/);
  });

  it("names a duplicate, and says which row owns the domain", () => {
    const duplicated = [
      { name: "One", icon: "", domains: ["a.test"], regexes: [] },
      { name: "one", icon: "", domains: ["www.A.test"], regexes: [] },
    ] as Shop[];
    const found = issues(duplicated, 1);
    expect(found.name).toBe("Another shop already has this name");
    expect(found.domainAt[0]).toBe("Already used by One");
    expect(
      found.regexAt.length,
      "a shop with no patterns has no pattern errors — the icon alone is valid"
    ).toBe(0);
  });

  it("flags duplicates and casing within one row", () => {
    const duplicated = [
      {
        name: "One",
        icon: "",
        domains: ["Example.test", "www.EXAMPLE.test"],
        regexes: [],
      },
    ] as Shop[];
    expect(issues(duplicated, 0).domainAt).toStrictEqual([
      "",
      "Already used by One",
    ]);

    const cased = [
      { name: "One", icon: "", domains: ["A.test"], regexes: [] },
      { name: "Two", icon: "", domains: ["a.test"], regexes: [] },
    ] as Shop[];
    expect(issues(cased, 1).domainAt).toStrictEqual(["Already used by One"]);
  });
});
