/**
 * The shop list as data: what it parses to, what a domain is, which entry owns
 * one, and where a dragged row lands.
 *
 * Ported from the model half of `tests/sections/11-shops.js`. The half that
 * draws — `shopOf`, the badges, the editor's dialog — is React work and stays
 * in the old suite until the DOM batch is ported.
 */
import { describe, expect, it } from "vitest";
import {
  canonicalDomains,
  compilePattern,
  domainOwner,
  moveItem,
  nameTaken,
  normalizeDomain,
  shopsFromJson,
  shopsToJson,
} from "../../src/features/shops/shop-model";

const names = (list: { name: string }[]) => list.map((shop) => shop.name);
const PRESETS = ["DLsite", "FANZA", "Toranoana", "Melonbooks"];

describe("the shop list as a setting", () => {
  it("reads absent or unreadable as the presets", () => {
    expect(
      names(shopsFromJson(null)),
      "absent — a library that never opened the editor"
    ).toStrictEqual(PRESETS);
    expect(
      names(shopsFromJson("{not json")),
      "a value that does not parse"
    ).toStrictEqual(PRESETS);
    expect(names(shopsFromJson('{"a":1}')), "the wrong shape").toStrictEqual(
      PRESETS
    );
  });

  it("keeps an empty list as a value, not an absence", () => {
    expect(shopsFromJson("[]")).toStrictEqual([]);
  });

  it("keeps usable entries, normalises their domains, drops the rest", () => {
    const parsed = shopsFromJson(
      JSON.stringify([
        {
          name: "  Example  ",
          icon: "",
          domains: ["WWW.Example.com", "m.example.com/"],
          regexes: ["/x/(\\d+)"],
        },
        { name: "", domains: ["nope.com"] },
        { name: "NoDomains", domains: [] },
        { name: "NoPatterns", domains: ["plain.test"] },
      ])
    );

    expect(parsed).toStrictEqual([
      {
        name: "Example",
        icon: "",
        domains: ["example.com", "m.example.com"],
        regexes: ["/x/(\\d+)"],
      },
      { name: "NoPatterns", icon: "", domains: ["plain.test"], regexes: [] },
    ]);
  });

  it("drops unusable domains and duplicate names or domains", () => {
    const parsed = shopsFromJson(
      JSON.stringify([
        {
          name: "First",
          icon: "",
          domains: ["com", "*.dlsite.com", "first.test", "first.test"],
          regexes: [],
        },
        {
          name: "Second",
          icon: "",
          domains: ["sub.first.test"],
          regexes: [],
        },
        {
          name: "first",
          icon: "",
          domains: ["other.test"],
          regexes: [],
        },
      ])
    );

    expect(parsed).toStrictEqual([
      {
        name: "First",
        icon: "",
        domains: ["first.test"],
        regexes: [],
      },
    ]);
  });

  it("keeps only icon values the build can draw", () => {
    const parsed = shopsFromJson(
      JSON.stringify([
        {
          name: "Asset",
          icon: "asset:shops/uploaded-abc.png",
          domains: ["asset.test"],
          regexes: [],
        },
        {
          name: "Builtin",
          icon: "builtin:dlsite",
          domains: ["builtin.test"],
          regexes: [],
        },
        {
          name: "Legacy",
          icon: "data:image/png;base64,AA==",
          domains: ["legacy.test"],
          regexes: [],
        },
        {
          name: "UnknownBuiltin",
          icon: "builtin:unknown",
          domains: ["unknown.test"],
          regexes: [],
        },
        {
          name: "Traversal",
          icon: "asset:shops/../secret.png",
          domains: ["traversal.test"],
          regexes: [],
        },
      ])
    );

    expect(parsed.map((shop) => [shop.name, shop.icon])).toStrictEqual([
      ["Asset", "asset:shops/uploaded-abc.png"],
      ["Builtin", "builtin:dlsite"],
      ["Legacy", ""],
      ["UnknownBuiltin", ""],
      ["Traversal", ""],
    ]);
  });

  it("round-trips through the settings string unchanged", () => {
    const parsed = shopsFromJson(
      JSON.stringify([
        {
          name: "Example",
          icon: "",
          domains: ["example.com"],
          regexes: ["/x/(\\d+)"],
        },
      ])
    );
    expect(shopsFromJson(shopsToJson(parsed))).toStrictEqual(parsed);
  });
});

describe("domains", () => {
  it("collapses a URL to the host it names", () => {
    expect(
      normalizeDomain(" HTTPS://WWW.DLsite.com:443/a/b?c "),
      "scheme, case, port, path, `www.` and space all collapse"
    ).toBe("dlsite.com");
    expect(
      normalizeDomain("dlsite.com."),
      "a trailing dot is the same host"
    ).toBe("dlsite.com");
    expect(
      normalizeDomain("user@www.dlsite.com"),
      "a user part is not part of the host"
    ).toBe("dlsite.com");
    expect(
      normalizeDomain("https://example.com/path/user@example.org"),
      "an @ in the path does not look like user info"
    ).toBe("example.com");
    expect(
      normalizeDomain("example.com/go?to=http://other.org"),
      "a scheme in the query does not replace the host"
    ).toBe("example.com");
  });

  it("keeps an internationalised name the way the browser keeps it", () => {
    expect(normalizeDomain("例え.jp")).toBe("xn--r8jz45g.jp");
    expect(canonicalDomains(["例え.jp"])).toStrictEqual(["xn--r8jz45g.jp"]);
  });

  it("accepts only a domain the matcher could meet", () => {
    expect(canonicalDomains(["dlsite.com"])).toStrictEqual(["dlsite.com"]);
    expect(canonicalDomains(["www.dlsite.com"])).toStrictEqual(["dlsite.com"]);
    expect(canonicalDomains(["dlsite"])).toStrictEqual([]);
    expect(canonicalDomains(["*.dlsite.com"])).toStrictEqual([]);
    expect(canonicalDomains([""])).toStrictEqual([]);
  });

  it("treats overlapping domains as one shop", () => {
    const broader = shopsFromJson(
      JSON.stringify([{ name: "One", domains: ["dmm.co.jp"] }])
    );
    const narrower = shopsFromJson(
      JSON.stringify([{ name: "Two", domains: ["book.dmm.co.jp"] }])
    );

    expect(
      domainOwner(broader, "book.dmm.co.jp", -1)?.name,
      "a subdomain of a taken domain is taken — the broader entry would shadow it"
    ).toBe("One");
    expect(
      domainOwner(narrower, "dmm.co.jp", -1)?.name,
      "and so is the domain a taken subdomain sits under"
    ).toBe("Two");
    expect(
      domainOwner(broader, "notdmm.co.jp", -1),
      "a lookalike host is not a subdomain"
    ).toBeNull();
  });
});

describe("patterns", () => {
  it("compiles a literal and drops the g flag", () => {
    const literal = compilePattern("/g/(\\d+)/gi");
    expect(literal).toBeTruthy();
    expect(
      [literal?.exec("/g/12/")?.[1], literal?.exec("/g/12/")?.[1]],
      "one pattern answers the same way every time"
    ).toStrictEqual(["12", "12"]);
  });

  it("keeps path patterns ending in letters or a slash as bare sources", () => {
    for (const path of [
      "/product/123/item",
      "/foo/g",
      "/books/work/",
      "/gallery/i",
    ]) {
      expect(compilePattern(path)?.test(path), path + " matches itself").toBe(
        true
      );
    }
    const gallery = compilePattern("/gallery/i");
    expect(
      gallery?.test("/GALLERY/i"),
      "a path ending in a flag letter is not a case-insensitive literal"
    ).toBe(false);
    expect(gallery?.test("gallery")).toBe(false);
  });

  it("returns null rather than throwing on a bad one", () => {
    expect(compilePattern("([a-z")).toBeNull();
    expect(compilePattern("")).toBeNull();
  });
});

describe("the editor's rules", () => {
  const list = shopsFromJson(
    JSON.stringify([
      { name: "One", domains: ["one.test"] },
      { name: "Two", domains: ["Two.test"] },
    ])
  );

  it("compares names ignoring case and space", () => {
    expect(nameTaken(list, " one ", -1)).toBe(true);
    expect(nameTaken(list, " One ", 0)).toBe(false);
  });

  it("reports the owner of a domain as the matcher compares it", () => {
    expect(domainOwner(list, "www.TWO.test", -1)?.name).toBe("Two");
    expect(domainOwner(list, "free.test", -1)).toBeNull();
    const cased = shopsFromJson(
      JSON.stringify([{ name: "Cased", domains: ["Example.Test"] }])
    );
    expect(
      domainOwner(cased, "www.EXAMPLE.test", -1)?.name,
      "the owned side is normalised too"
    ).toBe("Cased");
  });
});

describe("a dragged row", () => {
  // The event reports indices from before the move; removing the item first
  // shifts everything after it down one, so the insertion point has to come
  // down too. Without that, the two halves of one gap landed in two places.
  const list = ["A", "B", "C", "D"];

  it("lands on the line the drop names", () => {
    expect(moveItem(list, 0, 1, true)).toStrictEqual(["B", "A", "C", "D"]);
    expect(moveItem(list, 0, 1, false)).toStrictEqual(["A", "B", "C", "D"]);
    expect(moveItem(list, 3, 0, false)).toStrictEqual(["D", "A", "B", "C"]);
    expect(
      moveItem(list, 3, 0, true),
      "the two halves of the gap after A are one place"
    ).toStrictEqual(moveItem(list, 3, 1, false));
  });
});
