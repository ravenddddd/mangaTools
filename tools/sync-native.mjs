#!/usr/bin/env node
/**
 * Generates `src/i18n/locales/native/<locale>.jsonc` from Stash's catalogs.
 *
 * The plugin borrows Stash's vocabulary as `native.` keys so those words
 * follow the plugin's language too. The words are copied from Stash rather than
 * fetched at run time: Stash's locale files ship as lazy chunks, so the browser
 * cannot ask the host for another language.
 *
 * The ids are the hand-maintained list in `locales/native/keys.jsonc`; this
 * script validates the list against Stash and writes one file per language.
 * The governance test in `tests/unit/i18n.test.ts` checks that the merged
 * catalogs agree; `pnpm format` regenerates the registry that merges them.
 *
 * Usage:
 *
 *   pnpm i18n:native [--stash <path> | --ref <tag|sha>] [--check]
 *
 * Source: `--stash <path>` (or `$STASH_SRC`) reads a Stash checkout; without it
 * the files are fetched from GitHub at `--ref` (defaults to `develop`). A
 * language Stash has no file for falls back to en-GB, as Stash itself does.
 * `--check` reports what would change and exits non-zero.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NATIVE_DIR, catalogFiles, localeOf } from "./catalog-files.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const CHECK = args.includes("--check");
const option = (name, fallback) => {
  const at = args.indexOf(name);
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
};

const checkoutArg = option("--stash", process.env.STASH_SRC ?? "");
const refArg = option("--ref", "");

const source = checkoutArg
  ? { kind: "checkout", dir: path.resolve(checkoutArg) }
  : { kind: "github", ref: refArg || "develop" };

const outDir = path.join(ROOT, NATIVE_DIR);
const keysFile = path.join(outDir, "keys.jsonc");
const HEADER =
  "// Generated from Stash's locale files by tools/sync-native.mjs. Do not edit.";
const STASH_LOCALES_DIR = "ui/v2.5/src/locales";

const locales = catalogFiles().map(localeOf);
const stashLocaleUrl = (locale) =>
  `https://raw.githubusercontent.com/stashapp/stash/${source.ref}/${STASH_LOCALES_DIR}/${locale}.json`;

/** The hand-maintained ids, validated as `native.<id>` keys repeating itself. */
function readKeyIds() {
  const text = readFileSync(keysFile, "utf8");
  const ids = [];
  for (const match of text.matchAll(
    /^[ \t]*"((?:[^"\\]|\\.)+)"[ \t]*:[ \t]*"((?:[^"\\]|\\.)*)",?[ \t]*\r?$/gm
  )) {
    const key = match[1];
    if (match[2] !== key) {
      throw new Error(
        `${keysFile}: ${key} must repeat its own key as the value`
      );
    }
    if (!key.startsWith("native.")) {
      throw new Error(`${keysFile}: ${key} is not a native key`);
    }
    ids.push(key.slice("native.".length));
  }
  return ids.sort();
}

/** A Stash locale file, flattened to dotted keys. */
function flatten(value, prefix = "", out = {}) {
  for (const [key, entry] of Object.entries(value)) {
    const full = `${prefix}${key}`;
    if (entry && typeof entry === "object") flatten(entry, `${full}.`, out);
    else out[full] = String(entry);
  }
  return out;
}

const messageOf = (error) =>
  error instanceof Error ? error.message : String(error);

function parseLocale(text, label) {
  try {
    return flatten(JSON.parse(text));
  } catch (error) {
    throw new Error(
      `sync-native: could not parse ${label}: ${messageOf(error)}`
    );
  }
}

/** The locale's words, or null when Stash has no file for that language. */
function readLocale(locale) {
  if (source.kind === "checkout") {
    const file = path.join(source.dir, STASH_LOCALES_DIR, `${locale}.json`);
    if (!existsSync(file)) return null;
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch (error) {
      throw new Error(
        `sync-native: could not read ${file}: ${messageOf(error)}`
      );
    }
    return parseLocale(text, file);
  }

  const url = stashLocaleUrl(locale);
  let output;
  try {
    output = execFileSync("curl", ["-sS", "-L", "-w", "\n%{http_code}", url], {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    });
  } catch (error) {
    throw new Error(`sync-native: could not fetch ${url}: ${messageOf(error)}`);
  }
  const split = output.lastIndexOf("\n");
  const body = output.slice(0, split);
  const status = output.slice(split + 1).trim();
  if (status === "404") return null;
  if (!/^2\d\d$/.test(status)) {
    throw new Error(`sync-native: ${url} answered HTTP ${status || "unknown"}`);
  }
  return parseLocale(body, url);
}

function readLocaleOrExit(locale) {
  try {
    return readLocale(locale);
  } catch (error) {
    console.error(messageOf(error));
    process.exit(1);
  }
}

const used = readKeyIds();
let sourceLocale = null;
if (used.length > 0) {
  sourceLocale = readLocaleOrExit("en-GB");
  if (!sourceLocale) {
    console.error(
      source.kind === "checkout"
        ? `sync-native: ${path.join(source.dir, STASH_LOCALES_DIR)}/en-GB.json is missing`
        : `sync-native: could not fetch ${stashLocaleUrl("en-GB")} — check the ref and HTTPS_PROXY`
    );
    process.exit(1);
  }
  const missing = used.filter((id) => !sourceLocale[id]);
  if (missing.length) {
    console.error(
      `sync-native: Stash has no en-GB message for ${missing.join(", ")} — the key is likely stale`
    );
    process.exit(1);
  }
}

/** The file's content: the header, then one `native.` key per line, sorted. */
function contentOf(table) {
  const lines = used.map(
    (id) =>
      `  ${JSON.stringify(`native.${id}`)}: ${JSON.stringify(table[id] ?? sourceLocale?.[id])}`
  );
  const body = lines.length ? `{\n${lines.join(",\n")}\n}` : "{}";
  return `${HEADER}\n${body}\n`;
}

let changed = false;
for (const locale of locales) {
  let table = {};
  if (used.length > 0) {
    if (locale === "en-GB") {
      table = sourceLocale;
    } else {
      const read = readLocaleOrExit(locale);
      if (!read) {
        console.warn(
          `sync-native: Stash has no ${locale} locale; copying en-GB`
        );
      }
      table = read ?? sourceLocale;
    }
  }
  const wanted = contentOf(table);
  const file = path.join(outDir, `${locale}.jsonc`);
  const current = existsSync(file) ? readFileSync(file, "utf8") : null;
  if (current === wanted) continue;
  changed = true;
  if (CHECK) {
    console.error(`${file}: out of date`);
  } else {
    writeFileSync(file, wanted);
    console.log(`${file}: ${used.length} entries`);
  }
}

if (CHECK) {
  if (changed) process.exit(1);
} else if (!changed) {
  console.log(`sync-native: ${locales.length} catalogs already current`);
}

if (used.length === 0) {
  console.log("sync-native: no native keys");
} else if (source.kind === "checkout") {
  try {
    const revision = execFileSync(
      "git",
      ["-C", source.dir, "rev-parse", "--short", "HEAD"],
      { encoding: "utf8" }
    ).trim();
    console.log(`sync-native: Stash checkout at ${revision}`);
  } catch {
    // Not a checkout; the words are still valid.
  }
} else {
  console.log(`sync-native: Stash ${source.ref} from GitHub`);
}
