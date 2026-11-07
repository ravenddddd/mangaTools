import { defineConfig } from "vitest/config";

/**
 * Unit tests only, in node.
 *
 * A unit test imports the module it is about, rather than requiring the built
 * bundle and reading the namespace it publishes — which is the whole reason
 * this tree exists beside `tests/smoke.js` and `tests/reader.js` while the old
 * sections are ported across. Those two still run against `dist/`, so they are
 * not in this config; they are run by the same `pnpm test`.
 *
 * The artifacts suite reads `dist/`, so it needs `pnpm build` first — which is
 * what `pnpm test` does before this runs. Running `pnpm test:unit` on a clean
 * checkout fails there, deliberately: the bundle is what is being checked.
 *
 * `environment: "node"` is deliberate and not a placeholder. The modules this
 * suite starts with are pure: their DOM work happens inside functions, and the
 * only browser object they read at import time is `window`, which the setup
 * file supplies. A test that needs a real document opts in with a per-file
 * `@vitest-environment jsdom` once that dependency is added, rather than
 * dragging jsdom into every file.
 */
export default defineConfig({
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
