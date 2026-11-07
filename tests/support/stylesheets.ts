/**
 * The package's stylesheets, as the manifest loads them.
 *
 * The split ended the two half-named files: there are nine surfaces now, and
 * the manifest's `ui.css` is the list and the order. Tests that are about the
 * stylesheet as a whole read them the way Stash does — all of them, in that
 * order — rather than naming a file the package no longer has.
 *
 * `pnpm test` builds before this runs, so the files are in `dist/`.
 */
import fs from "node:fs";
import path from "node:path";
import { load } from "js-yaml";

const DIST = path.resolve("dist");

/** The stylesheet names `ui.css` lists, in load order */
export function stylesheetNames(): string[] {
  const manifest = load(
    fs.readFileSync(path.join(DIST, "mangaTools.yml"), "utf8")
  ) as { ui?: { css?: string[] } };
  return manifest.ui?.css || [];
}

/** Every stylesheet the package ships, concatenated in load order */
export function allCss(): string {
  return stylesheetNames()
    .map((name) => fs.readFileSync(path.join(DIST, name), "utf8"))
    .join("\n");
}
