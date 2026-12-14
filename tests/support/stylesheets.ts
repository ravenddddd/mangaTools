/**
 * The package's stylesheet, as the manifest loads it.
 *
 * The partials under `src/styles/` are concatenated at build time into the one
 * file `ui.css` names, in `index.css`'s order (`build.mjs`). Tests that are
 * about the stylesheet as a whole read the shipped file the way Stash does,
 * rather than reassembling the partials themselves.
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
