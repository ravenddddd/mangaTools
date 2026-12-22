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
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { load } from "js-yaml";
import { parse, printParseErrorCode } from "jsonc-parser";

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
 * The stylesheet is not here — see STYLES and STYLE_ORDER: it is authored one
 * file per surface under `src/styles/`, and the build concatenates them into
 * the one `ui.css` file the manifest names.
 */
const FILES = [
  MANIFEST,
  "README.md",
  // The manifest's `exec`: the Python process Stash runs for the plugin's tasks.
  // Copied as it is, like the package beside it.
  "mangaTools.py",
];

/**
 * The stylesheet: source directory → the name the package publishes.
 *
 * The pieces are authored one file per surface, under `src/styles/`, and copied
 * verbatim: there is no preprocessor, and the rationale comments beside the
 * rules are part of the source. `index.css` names the partials in cascade
 * order; the build expands those `@import`s itself rather than bundling the
 * file, because esbuild would replace the comments with its own path comments.
 * The artifact test reads the same entry and checks the list against the
 * folder.
 */
const STYLES = `${ID}.css`;
const STYLES_DIR = path.join(SRC, "styles");
const STYLE_ORDER = [
  ...fs
    .readFileSync(path.join(STYLES_DIR, "index.css"), "utf8")
    .matchAll(/@import\s+["']\.\/([\w-]+)\.css["']/g),
].map((match) => match[1]);

/** Copied whole: the directory the manifest maps at `ui.assets` */
const DIRECTORIES = ["assets"];

/**
 * The Python package, `.py` only: bytecode and `__pycache__` never ship.
 *
 * A directory copy would do except for those two, and a stale `.pyc` from a
 * different interpreter is a failure that looks like a code bug.
 */
const PYTHON_PACKAGE = "backend";

function copyPython(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.name === "__pycache__" || entry.name.startsWith(".")) continue;
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) {
      copyPython(source, target);
    } else if (entry.name.endsWith(".py")) {
      fs.copyFileSync(source, target);
    }
  }
}

const entry = ["tsx", "ts"]
  .map((extension) => path.join(SRC, `${ID}.${extension}`))
  .find((candidate) => fs.existsSync(candidate));

if (!entry) {
  console.error(`no entry point: expected src/${ID}.tsx or src/${ID}.ts`);
  process.exit(1);
}

// **The manifest, before anything is written or removed.**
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

// The manifest is what Stash reads: a stylesheet or script the build does not
// publish is a 404 or a missing plugin, and one it publishes without naming is a
// file nobody loads.
const namedStyle = (manifest?.ui?.css || []).join(", ");
if (namedStyle !== STYLES) {
  console.error(
    `ui.css in ${MANIFEST} names "${namedStyle}", but the build writes "${STYLES}". ` +
      "They have to agree."
  );
  process.exit(1);
}
const namedScripts = (manifest?.ui?.javascript || []).join(", ");
if (namedScripts !== `${ID}.js`) {
  console.error(
    `ui.javascript in ${MANIFEST} names "${namedScripts}", but the build writes "${ID}.js". ` +
      "They have to agree."
  );
  process.exit(1);
}
for (const arg of manifest?.exec || []) {
  if (typeof arg !== "string" || !arg.startsWith("{pluginDir}/")) continue;
  const file = arg.slice("{pluginDir}/".length);
  if (!FILES.includes(file)) {
    console.error(
      `exec in ${MANIFEST} names "${file}", which the build does not copy.`
    );
    process.exit(1);
  }
}
for (const name of STYLE_ORDER) {
  if (!fs.existsSync(path.join(STYLES_DIR, name + ".css"))) {
    console.error(
      `src/styles/index.css names ${name}.css, which does not exist.`
    );
    process.exit(1);
  }
}

// Built in a staging directory and moved into place only after every step
// succeeds, so a failed build never leaves dist/ empty or half-written.
const OUT = path.join(ROOT, ".dist-build");
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

/**
 * `.jsonc` message catalogs: strict JSON plus comments, so a string can say
 * where it came from. esbuild's JSON loader rejects the comments, so the file
 * is parsed here and handed over as a module.
 */
const jsonc = {
  name: "jsonc",
  setup(build) {
    build.onLoad({ filter: /\.jsonc$/ }, (args) => {
      const source = fs.readFileSync(args.path, "utf8");
      const errors = [];
      const value = parse(source, errors, { allowTrailingComma: true });
      if (errors.length) {
        return {
          errors: errors.map((error) => ({
            text: `${args.path}: ${printParseErrorCode(error.error)} at offset ${error.offset}`,
          })),
        };
      }
      return {
        contents: `export default ${JSON.stringify(value)};`,
        loader: "js",
      };
    });
  },
};

await build({
  entryPoints: [entry],
  outfile: path.join(OUT, `${ID}.js`),
  bundle: true,
  // A plain script, not a module: Stash loads plugin files with a <script> tag,
  // so a module's top-level `import`/`export` would not parse there.
  format: "iife",
  target: "es2019",
  // Minified in the package: Stash loads this script on every page, and the
  // MIT notice in page-curl.ts is a legal (`/*!`) comment that survives.
  minify: true,
  sourcemap: false,
  logLevel: "warning",
  // The same tsconfig the type-checker reads, so both agree on the JSX transform
  // and the target rather than restating either here.
  // `@/x` -> src/x, matching tsconfig's paths. Scoped packages (`@scope/pkg`)
  // are not affected: the alias matches `@` and `@/...` only.
  alias: {
    "@": SRC,
    react: path.join(SRC, "ui", "react.ts"),
    "react-dom": path.join(SRC, "ui", "react-dom.ts"),
  },
  tsconfig: path.join(ROOT, "tsconfig.json"),
  plugins: [jsonc],
});

for (const file of FILES) {
  fs.copyFileSync(path.join(ROOT, file), path.join(OUT, file));
}

fs.writeFileSync(
  path.join(OUT, STYLES),
  STYLE_ORDER.map((name) =>
    fs.readFileSync(path.join(STYLES_DIR, name + ".css"), "utf8")
  ).join("\n")
);

for (const directory of DIRECTORIES) {
  fs.cpSync(path.join(ROOT, directory), path.join(OUT, directory), {
    recursive: true,
  });
}

copyPython(path.join(ROOT, PYTHON_PACKAGE), path.join(OUT, PYTHON_PACKAGE));

fs.rmSync(DIST, { recursive: true, force: true });
fs.renameSync(OUT, DIST);

console.log(`built dist/${ID}.js and copied ${FILES.join(", ")}, ${STYLES}`);
