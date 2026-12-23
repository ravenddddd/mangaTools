/**
 * What the build ships, and the contract it has with Stash.
 *
 * Ported from the bundle-shape and manifest blocks of
 * `tests/sections/04-artifacts.js`. These are properties of `dist/` rather than
 * of a module, which is exactly why they are worth asserting: a bundler option
 * changed to `esm`, a file the manifest names and the build forgets — each still
 * produces a package, and each only fails in a browser.
 *
 * `pnpm test` builds before this runs.
 */
import fs from "node:fs";
import path from "node:path";
import { load } from "js-yaml";
import { describe, expect, it } from "vitest";
import { allCss } from "../support/stylesheets";
import {
  CLEARABLE_FIELDS,
  CLEAR_FIELDS_TASK,
} from "../../src/features/settings/clear-fields";

const DIST = path.resolve("dist");
const pkg = JSON.parse(
  fs.readFileSync(path.resolve("package.json"), "utf8")
) as { version: string };
const read = (name: string) => fs.readFileSync(path.join(DIST, name), "utf8");
const exists = (name: string) => fs.existsSync(path.join(DIST, name));

describe("the bundle", () => {
  it("is a script and is self-contained", () => {
    // Stash loads it with a plain <script> tag.
    const files = fs.readdirSync(DIST).filter((f) => f.endsWith(".js"));
    expect(
      files.sort(),
      "the bundle, and nothing else: the server task is Python now"
    ).toStrictEqual(["mangaTools.js"]);

    const bundle = read("mangaTools.js");
    expect(
      /^\s*(import|export)[\s{"']/m.test(bundle),
      "no module syntax — Stash loads a plain script"
    ).toBe(false);
    expect(/\.createElement\(/.test(bundle), "JSX is transformed").toBe(true);
    expect(
      /mangaTools\.chapters\.bulk/.test(bundle),
      "the modules are inlined rather than left as separate files"
    ).toBe(true);
    expect(
      /window\.MangaTools\s*=/.test(bundle),
      "the plugin exports no global namespace"
    ).toBe(false);
  });

  it("keeps the StPageFlip MIT notice and not the old experiment", () => {
    const bundle = read("mangaTools.js");
    expect(bundle).toContain("Copyright (c) 2020 Nodlik");
    expect(bundle).toContain("MIT License");
    expect(bundle).not.toContain("manga-reader-flip-page");
  });

  it("ships the licence and third-party notices", () => {
    for (const name of [
      "LICENSE",
      "NOTICE",
      "LICENSES/AGPL-3.0-only.txt",
      "LICENSES/MIT.txt",
    ]) {
      expect(exists(name), name).toBe(true);
    }
    expect(read("LICENSE")).toContain("GNU AFFERO GENERAL PUBLIC LICENSE");
    expect(read("NOTICE")).toContain("AGPL-3.0-only");
    expect(read("LICENSES/MIT.txt")).toContain("Copyright (c) 2020 Nodlik");
  });

  it("ships the shop favicons and no icon set of its own", () => {
    for (const name of ["dlsite", "fanza", "toranoana", "melonbooks"]) {
      expect(
        fs.existsSync(
          path.join(DIST, "assets", "shops", `favicon-${name}.ico`)
        ),
        `a served icon that was not packaged is an image over a 404`
      ).toBe(true);
    }
    expect(
      exists(path.join("assets", "icons")),
      "the bundled SVGs are gone — the slots are Font Awesome names or uploads"
    ).toBe(false);
  });
});

describe("the manifest", () => {
  const manifest = load(read("mangaTools.yml")) as {
    name: string;
    version: string;
    interface: string;
    exec: string[];
    tasks: {
      name: string;
      description: string;
      defaultArgs: unknown;
    }[];
    ui: { javascript: string[]; css: string[] };
  };

  it("names the plugin and carries a plain three-part version", () => {
    expect(manifest.name.trim()).toBeTruthy();
    // The publishing repository appends the commit to it, and Stash compares the
    // two to decide whether an update is available.
    expect(/^\d+\.\d+\.\d+$/.test(manifest.version)).toBe(true);
  });

  it("matches the version in package.json", () => {
    // Both files are bumped together at release, so a mismatch means one of
    // them was missed.
    expect(manifest.version).toBe(pkg.version);
  });

  it("names the task script Stash runs, and the package carries it", () => {
    // A Python process: `python` plus the script, and the raw interface that
    // spawns it. The `{pluginDir}/` prefix is Stash's, not a dist path.
    expect(manifest.interface).toBe("raw");
    expect(manifest.exec.length).toBe(2);
    expect(manifest.exec[0]).toBe("python");
    const script = manifest.exec[1].replace("{pluginDir}/", "");
    expect(exists(script), script).toBe(true);
  });

  it("declares the tasks the plugin sends, by their names", () => {
    // Stash looks a task up by this string; a mismatch queues nothing.
    const names = manifest.tasks.map((task) => task.name);
    expect(names).toContain(CLEAR_FIELDS_TASK);

    const clear = manifest.tasks.find(
      (task) => task.name === CLEAR_FIELDS_TASK
    );
    expect(clear?.description.trim()).toBeTruthy();
    expect(
      clear?.description,
      "the Tasks page's own button removes nothing"
    ).toMatch(/removes nothing/);
    expect(clear?.defaultArgs).toStrictEqual({
      mode: "task",
      fields: "all",
      dryRun: "true",
    });
  });

  it("has a task module that knows every clearable field", () => {
    // A key missing there is a field the dialog promises to clear and a run
    // handed `all` silently leaves behind.
    const tasks = read(path.join("backend", "ops", "tasks.py"));
    for (const field of CLEARABLE_FIELDS) {
      expect(tasks.includes(field), field).toBe(true);
    }
  });

  it("ships the Python process the manifest runs", () => {
    for (const name of [
      "mangaTools.py",
      "backend/entry/main.py",
      "backend/ops/tasks.py",
    ]) {
      expect(exists(name), `${name} is named by exec or imported by it`).toBe(
        true
      );
    }
  });

  it("names files the build actually put there", () => {
    for (const [what, names] of [
      ["ui.javascript", manifest.ui.javascript],
      ["ui.css", manifest.ui.css],
    ] as const) {
      expect(Array.isArray(names) && names.length > 0, what).toBe(true);
      for (const name of names) {
        expect(exists(name), `${what} names ${name}`).toBe(true);
      }
    }
  });
});

describe("the stylesheet partials", () => {
  const dir = path.join("src", "styles");
  const order = [
    ...fs
      .readFileSync(path.join(dir, "index.css"), "utf8")
      .matchAll(/@import\s+["']\.\/([\w-]+)\.css["']/g),
  ].map((match) => match[1]);
  const partials = fs
    .readdirSync(dir)
    .filter((file) => file.endsWith(".css") && file !== "index.css")
    .map((file) => file.replace(/\.css$/, ""));

  it("lists every partial, once, in index.css", () => {
    // An orphan partial would never ship, and a name with no file would fail
    // the build; both are silent without this check.
    expect([...partials].sort()).toEqual([...order].sort());
    expect(new Set(order).size).toBe(order.length);
  });

  it("ships them concatenated in that order", () => {
    const shipped = read("mangaTools.css");
    const expected = order
      .map((name) => fs.readFileSync(path.join(dir, `${name}.css`), "utf8"))
      .join("\n");
    expect(shipped).toBe(expected);
  });
});

describe("the chapters tab's hidden Create button", () => {
  it("is hidden by its class", () => {
    // Stash replaces its panel with the form, so its Create button is taken out
    // of sight while the plugin's editor is open; a class with no rule behind it
    // hides nothing, and that shipped once already.
    expect(
      /\.manga-reader-chapters-editing\s*\{[^}]*display:\s*none/.test(allCss())
    ).toBe(true);
  });
});

describe("the managing half's stylesheet", () => {
  const css = () => allCss();

  it("has balanced braces", () => {
    const text = css();
    expect((text.match(/\{/g) || []).length).toBe(
      (text.match(/\}/g) || []).length
    );
  });

  it("rests the badge at the same opacity as Stash's studio overlay, and fades it on hover", () => {
    const text = css();
    expect(/\.manga-tools-badge\s*\{[^}]*opacity:\s*0\.75/.test(text)).toBe(
      true
    );
    expect(
      /\.gallery-card:hover\s+\.manga-tools-badge[^{]*\{[^}]*opacity:\s*0/.test(
        text
      ),
      "the hover fade-out rule is what keeps it off the cover"
    ).toBe(true);
  });

  it("gives the badge a positioning context", () => {
    // Without it the badge lands below the title rather than on the cover. The
    // :has scopes the rule to cards this plugin put a badge on, leaving every
    // other native gallery card untouched.
    expect(
      /\.gallery-card\s+\.thumbnail-section:has\(>\s*\.manga-tools-badge\)\s*\{[^}]*position:\s*relative/.test(
        css()
      )
    ).toBe(true);
  });

  it("sizes the flag, and the mark that stands in for one", () => {
    const text = css();
    expect(/\.manga-tools-badge\s+\.fi\s*\{[^}]*height:/.test(text)).toBe(true);
    // Sized to the flag rather than to the text around it, or the one badge that
    // carries it comes out a different height from every other badge.
    expect(
      /\.manga-tools-language-mark\s*\{[^}]*font-size:\s*0\.9rem/.test(text)
    ).toBe(true);
  });

  it("bounds only the values it cannot name", () => {
    const text = css();
    const bounded = /\.manga-tools-badge\.is-unknown\s*\{([^}]*)\}/.exec(text);
    expect(
      bounded && /text-overflow:\s*ellipsis/.test(bounded[1]),
      "an unrecognised value is bounded and ellipsised"
    ).toBe(true);
    expect(
      /\.manga-tools-badge\.is-name\s*\{[^}]*text-overflow/.test(text),
      "a recognised language name is shown whole"
    ).toBe(false);
  });

  it("hides the criterion's own tag row with !important", () => {
    // Bootstrap's d-flex is display: flex !important, so a plain display: none
    // loses — and the row would show the same selection twice.
    const rule =
      /\.criterion-list \[data-manga-tools-card\] \.filter-tags\s*\{([^}]*)\}/.exec(
        css()
      );
    expect(rule, "the editor's own tag row should be hidden").toBeTruthy();
    expect(/display:\s*none\s*!important/.test(rule?.[1] || "")).toBe(true);
  });
});
