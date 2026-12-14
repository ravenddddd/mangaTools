import path from "node:path";
import { parse, printParseErrorCode, type ParseError } from "jsonc-parser";
import { defineConfig } from "vitest/config";

/**
 * `.jsonc` message catalogs. Vite's JSON plugin only reads strict JSON, so the
 * file is parsed here and handed over as a module; the build has the same
 * plugin for esbuild.
 */
const jsonc = {
  name: "jsonc",
  enforce: "pre" as const,
  transform(code: string, id: string) {
    if (!id.replace(/\?.*$/, "").endsWith(".jsonc")) return null;
    const errors: ParseError[] = [];
    const value = parse(code, errors, { allowTrailingComma: true });
    if (errors.length) {
      const first = errors[0];
      throw new Error(
        `${id}: ${first ? printParseErrorCode(first.error) : "parse error"} at offset ${first?.offset ?? 0}`
      );
    }
    return { code: `export default ${JSON.stringify(value)};`, map: null };
  },
};

/**
 * Unit tests only, in node.
 *
 * A unit test imports the module it is about, rather than requiring the built
 * bundle and reading the namespace it publishes. The artifacts tests are the
 * exception by design: they read `dist/`, because what they check is the
 * package — the bundle's shape, the manifest, the shipped stylesheets.
 *
 * The artifacts suite therefore needs `pnpm build` first — which is what
 * `pnpm test` does before this runs. Running `pnpm test:unit` on a clean
 * checkout fails there, deliberately: the bundle is what is being checked.
 *
 * `environment: "node"` is deliberate and not a placeholder. The modules this
 * suite starts with are pure: their DOM work happens inside functions, and the
 * only browser object they read at import time is `window`, which the setup
 * file supplies. A test that needs a real document opts in with a per-file
 * `@vitest-environment jsdom`, rather than dragging jsdom into every file.
 */
export default defineConfig({
  plugins: [jsonc],
  resolve: {
    // Mirrors tsconfig's `paths` and build.mjs's alias.
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/artifacts/**/*.test.ts"],
    environment: "node",
    setupFiles: ["tests/vitest.setup.ts"],
    // Measured with `pnpm test:coverage`; the ordinary run does not instrument.
    // The floors are a couple of points under what the suite reached when the
    // old sections retired (66 / 55 / 62 / 68 over `src/`), so an ordinary change
    // is not a red build and a module losing its tests is. Raise them when the
    // suite grows.
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      reporter: ["text-summary"],
      thresholds: {
        statements: 64,
        branches: 54,
        functions: 60,
        lines: 66,
      },
    },
  },
});
