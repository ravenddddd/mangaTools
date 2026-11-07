#!/usr/bin/env node
/**
 * Bundles the plugin into dist/, which is what gets packaged for Stash.
 *
 * One file, because that is what Stash loads: the plugin's imports are inlined
 * into `mangaTools.js` by esbuild, so the modules this repository is made of
 * never exist at runtime and there is no load order to get wrong.
 *
 * The rest of what a plugin needs at runtime is copied in beside it — the
 * manifest, the stylesheet, the README and the assets the manifest maps. The
 * manifest's version is left exactly as it is: the repository that publishes it
 * appends the source commit, in both the manifest and the package index, because
 * Stash decides whether an update is available by comparing those two.
 *
 * Packaging into a zip, and the index Stash reads, are not this file's business
 * either — the publishing repository does that for every plugin at once, from
 * whatever this leaves in dist/.
 */
import { buildSync } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { load } from "js-yaml";

const ROOT = import.meta.dirname;
const SRC = path.join(ROOT, "src");
const DIST = path.join(ROOT, "dist");

/** The plugin's ID: its entry point's name, and the name of the bundle */
const ID = "mangaTools";
/** The manifest, named once: it is copied, and it is parsed before it is */
const MANIFEST = "mangaTools.yml";

/**
 * Copied as they are: a file the manifest names, or the README.
 *
 * The stylesheets are not here — see STYLESHEETS: they are many files named by
 * `ui.css`, and the list of them is what the manifest and this build agree on.
 */
const FILES = [
  MANIFEST,
  "README.md",
  // The manifest's `exec`: the plugin's server-side task, run by Stash itself
  // rather than loaded into the page, so it is copied as it is and not bundled.
  "mangaToolsTasks.js",
];

/**
 * The stylesheets: source → the name the package publishes.
 *
 * One file per surface, under `src/styles/`, copied rather than bundled — there
 * is no `@import` and no preprocessor, and what is built is what is read.
 *
 * **The manifest's `ui.css` lists these published names in load order, and that
 * order is the cascade order.** The build checks the two agree; the manifest is
 * the authority, because it is what Stash reads.
 */
const STYLESHEETS = [
  "base",
  "cards",
  "filters",
  "forms",
  "shops",
  "settings",
  "chapters",
  "reader",
  "reader-overrides",
].map((surface) => ({
  source: path.join("src", "styles", surface + ".css"),
  name: surface + ".css",
}));

/** Copied whole: the directory the manifest maps at `ui.assets` */
const DIRECTORIES = ["assets"];

const entry = ["tsx", "ts"]
  .map((extension) => path.join(SRC, `${ID}.${extension}`))
  .find((candidate) => fs.existsSync(candidate));

if (!entry) {
  console.error(`no entry point: expected src/${ID}.tsx or src/${ID}.ts`);
  process.exit(1);
}

// Rebuilt from scratch: a file deleted from src/ would otherwise linger in dist/
// and be packaged.
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

buildSync({
  entryPoints: [entry],
  outfile: path.join(DIST, `${ID}.js`),
  bundle: true,
  // A plain script, not a module: Stash loads plugin files with a <script> tag,
  // so a module's top-level `import`/`export` would not parse there.
  format: "iife",
  target: "es2019",
  minify: false,
  sourcemap: false,
  logLevel: "warning",
  // The same tsconfig the type-checker reads, so both agree on the JSX transform
  // and the target rather than restating either here.
  tsconfig: path.join(ROOT, "tsconfig.json"),
});

// **The manifest, before it is copied anywhere.**
//
// It is the first thing Stash reads and the one file here whose syntax it refuses outright: a
// plugin whose manifest does not parse does not load at all, and all it takes is one unquoted
// colon — "…is no longer hidden: Stash draws…" — for the settings page, the fields, the
// lightbox and the reader to disappear together. That happened once, and the check is here
// rather than in the tests because it is *syntax*: there is nothing to test about a file that
// cannot be read, and everything that would read it runs against this build's output.
//
// The structural contract — which keys a setting has, what its type may be — is asserted in
// tests/artifacts/artifacts.test.ts, against the copy this makes. Two questions, two places: this
// one is "can it be parsed at all", and that one is "does it say what Stash expects".
const manifestPath = path.join(ROOT, MANIFEST);
let manifest;
try {
  manifest = load(fs.readFileSync(manifestPath, "utf8"));
} catch (e) {
  console.error(`${MANIFEST} is not valid YAML: ${e.message}`);
  process.exit(1);
}

// The two lists say the same thing in two places, and the manifest is the one
// Stash reads: a stylesheet the build does not publish is a 404 the page draws
// around, and one it publishes without naming is a file nobody loads.
const named = (manifest?.ui?.css || []).join(", ");
const built = STYLESHEETS.map((sheet) => sheet.name).join(", ");
if (named !== built) {
  console.error(
    `ui.css in ${MANIFEST} names "${named}", but the build copies "${built}". ` +
      "They have to agree, in the same order: that order is the cascade."
  );
  process.exit(1);
}

for (const file of FILES) {
  fs.copyFileSync(path.join(ROOT, file), path.join(DIST, file));
}

for (const sheet of STYLESHEETS) {
  fs.copyFileSync(path.join(ROOT, sheet.source), path.join(DIST, sheet.name));
}

for (const directory of DIRECTORIES) {
  fs.cpSync(path.join(ROOT, directory), path.join(DIST, directory), {
    recursive: true,
  });
}

console.log(
  `built dist/${ID}.js and copied ${FILES.join(", ")} and ${STYLESHEETS.length} stylesheet(s)`
);
