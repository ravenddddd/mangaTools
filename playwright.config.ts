import fs from "node:fs";
import { defineConfig } from "@playwright/test";

/**
 * End-to-end configuration.
 *
 * This is the baseline, not a feature suite: the one spec in `tests/e2e/` only
 * proves that Stash loads the bundle and that the management half mounts. It
 * needs a real Stash with this plugin installed, so it is not part of
 * `pnpm test` and the publishing workflow never runs it. Authentication, when
 * the instance has a password, is its API key sent as Stash's `ApiKey` header —
 * the SPA shell loads anonymously, and every GraphQL request the page makes
 * inherits the header. An instance with no password needs none of that.
 *
 * `.env` is read here rather than through a dependency: it is two lines, and the
 * file holds a token that must never be committed. It is the same file
 * `pnpm dev:install` reads.
 */
function loadDotEnv() {
  if (!fs.existsSync(".env")) return;
  for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    const key = match?.[1];
    if (!key || process.env[key] !== undefined) continue;
    process.env[key] = (match?.[2] ?? "").replace(/^["']|["']$/g, "");
  }
}

loadDotEnv();

const apiKey = process.env.STASH_API_KEY ?? "";

// No default address on purpose: where a Stash runs is the reader's business,
// not something to hard-code into a checked-in config.
const baseURL = process.env.STASH_URL ?? "";
if (!baseURL) {
  throw new Error(
    "STASH_URL is not set — copy .env.example to .env and fill it in"
  );
}

export default defineConfig({
  testDir: "tests/e2e",
  // One at a time: the specs share one instance, and a spec that opened a
  // lightbox leaves the next one starting from the same page state.
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL,
    headless: true,
    // The system Edge, so no browser download is needed. Change this (or pass
    // --project) on a machine that does not have it.
    channel: "msedge",
    viewport: { width: 1440, height: 900 },
    // Omitted entirely without a key: an empty header is not "no
    // authentication", it is a header saying the key is empty.
    ...(apiKey ? { extraHTTPHeaders: { ApiKey: apiKey } } : {}),
  },
});
