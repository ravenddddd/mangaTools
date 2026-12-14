/**
 * The reader's namespace: what it declares, and what it publishes, are one list.
 *
 * Ported from `tests/reader/02-namespace.js`. `MangaReaderNamespace` is the whole
 * API the reader's tests are written against — but a type declaration is not a
 * promise an implementation has to keep, since the module that publishes is not
 * the module that declares. A member that was renamed, dropped or never written
 * leaves a document that reads as an inventory and is not one; `readStrip` sat in
 * it for months, published by nothing.
 *
 * Names only. An implementation that grows a parameter the declaration has not is
 * the drift this cannot see — and it is the one this repo has actually had. What
 * pins that kind of drift is a caller, and the reader's own sections are full of
 * them.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NR } from "../../src/features/lightbox/namespace";
// The namespace is filled by the modules that publish to it, not by the one that
// declares it — which is exactly the drift this file exists to catch. Import them
// all, as the bundle does, before comparing.
import "../../src/features/lightbox/settings";
import "../../src/features/lightbox/layout/spreads";
import "../../src/features/lightbox/layout/scroll";
import "../../src/features/lightbox/input/touch";
import "../../src/features/lightbox/chrome/chrome";
import "../../src/features/lightbox/stash/stash-lightbox";
import "../../src/features/lightbox/takeover";
import "../../src/features/chapters/chapters";
import "../../src/features/chapters/chapters-edit";
import "../../src/features/chapters/chapters-import";

describe("the namespace", () => {
  it("declares exactly what it publishes", () => {
    const source = fs.readFileSync(
      path.join("src", "features", "lightbox", "namespace.ts"),
      "utf8"
    );
    const body = source
      .slice(source.indexOf("export interface MangaReaderNamespace {"))
      // Comments stripped first, as the stylesheet checks do: a member's own note
      // names it, and a check that reads prose passes for the wrong reason.
      .replace(/\/\*[\s\S]*?\*\//g, "");

    const declared = [
      ...body.matchAll(/^ {2}([A-Za-z_][A-Za-z0-9_]*)\s*[(:]/gm),
    ].map((match) => match[1]);
    const published = Object.keys(NR);

    expect(declared.length, "the document was read at all").toBeGreaterThan(20);

    expect(
      declared.filter((name) => !published.includes(name)),
      "a member declared and not published is one nothing can call, described as though it could"
    ).toStrictEqual([]);

    expect(
      published.filter((name) => !declared.includes(name)),
      "…and a member published and not declared is one the document does not know about"
    ).toStrictEqual([]);
  });
});
