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
import {
  CLEARABLE_FIELDS,
  CLEAR_FIELDS_TASK,
} from "../../src/settings/clear-fields";

const DIST = path.resolve("dist");
const read = (name: string) => fs.readFileSync(path.join(DIST, name), "utf8");
const exists = (name: string) => fs.existsSync(path.join(DIST, name));

describe("the bundle", () => {
  it("is a script and is self-contained", () => {
    // Stash loads it with a plain <script> tag.
    const files = fs.readdirSync(DIST).filter((f) => f.endsWith(".js"));
    expect(
      files.sort(),
      "the bundle, and the manifest's task script beside it"
    ).toStrictEqual(["mangaTools.js", "mangaToolsTasks.js"]);

    const bundle = read("mangaTools.js");
    expect(
      /^\s*(import|export)[\s{"']/m.test(bundle),
      "no module syntax — Stash loads a plain script"
    ).toBe(false);
    expect(/React\.createElement/.test(bundle), "JSX is transformed").toBe(
      true
    );
    expect(
      /window\.MangaTools\s*=/.test(bundle),
      "the modules are inlined rather than left as separate files"
    ).toBe(true);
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
    settings: {
      [key: string]: {
        displayName?: string;
        description?: string;
        type?: string;
      };
    };
    ui: { javascript: string[]; css: string[] };
  };

  it("names the plugin and carries a plain three-part version", () => {
    expect(manifest.name.trim()).toBeTruthy();
    // The publishing repository appends the commit to it, and Stash compares the
    // two to decide whether an update is available.
    expect(/^\d+\.\d+\.\d+$/.test(manifest.version)).toBe(true);
  });

  it("names the task script Stash runs, and the package carries it", () => {
    expect(manifest.interface).toBe("js");
    expect(manifest.exec.length).toBe(1);
    for (const file of manifest.exec) {
      expect(exists(file), file).toBe(true);
    }
  });

  it("declares one task, named what the settings page sends", () => {
    expect(manifest.tasks.length).toBe(1);
    const task = manifest.tasks[0];
    // Stash looks a task up by this string; a mismatch queues nothing.
    expect(task.name).toBe(CLEAR_FIELDS_TASK);
    expect(task.description.trim()).toBeTruthy();
    expect(
      task.description,
      "the Tasks page's own button removes nothing"
    ).toMatch(/removes nothing/);
    expect(task.defaultArgs).toStrictEqual({ fields: "all", dryRun: "true" });
  });

  it("has a task script that knows every clearable field", () => {
    // A key missing there is a field the dialog promises to clear and a run
    // handed `all` silently leaves behind.
    const tasks = read("mangaToolsTasks.js");
    for (const field of CLEARABLE_FIELDS) {
      expect(tasks.includes(field), field).toBe(true);
    }
  });

  it("uses only the settings types Stash can draw", () => {
    const TYPES = ["BOOLEAN", "NUMBER", "STRING"];
    const bad = Object.entries(manifest.settings || {})
      .filter(
        ([, setting]) =>
          typeof setting.displayName !== "string" ||
          typeof setting.description !== "string" ||
          !TYPES.includes(setting.type || "")
      )
      .map(([key]) => key);
    expect(
      bad,
      "a type Stash does not know is a manifest it will not read"
    ).toStrictEqual([]);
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

describe("the reader's stylesheet", () => {
  it("hides what the reader marks as hidden", () => {
    // The chapters tab's own button is marked, not restyled — and a mark with no
    // rule behind it hides nothing. A marked-but-visible button once shipped for
    // exactly this reason.
    expect(
      /\[data-manga-reader-hidden\]\s*\{[^}]*display:\s*none/.test(
        read("mangaReader.css")
      )
    ).toBe(true);
  });
});
