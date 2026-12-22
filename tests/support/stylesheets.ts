/**
 * The package's stylesheet, as the manifest loads it.
 *
 * `build.mjs` concatenates the partials under `src/styles/` into the one
 * stylesheet the manifest names, in `index.css` order. Tests read the shipped
 * file in `dist/` the way Stash does rather than reassembling the partials;
 * `pnpm test` builds first.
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
