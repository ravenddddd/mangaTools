// @vitest-environment jsdom
/**
 * The store following Stash's own writes.
 *
 * Ported from the refresh blocks of `tests/sections/09-bulk.js` and
 * `tests/sections/11-shops.js`. The store is filled by the plugin's own query,
 * not by the cache Stash's values come from, so a save made through Stash's own
 * forms is invisible to it unless the client's mutation wrapper asks again.
 *
 * The wrapper is installed by `start()`, once, so this file starts the tools half
 * for real — the same thing the entry does on a page.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { queries } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { start, stashClient } from "../../src/core/store";

const reads = () =>
  queries.filter((query) => query.text.includes("findGalleries")).length;

/** Lets a deferred refresh land */
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

/** Sends a mutation through the client the plugin wrapped */
async function mutate(name: string): Promise<void> {
  await (
    stashClient() as {
      mutate: (options: unknown) => Promise<unknown>;
    }
  ).mutate({
    mutation: { definitions: [{ name: { value: name } }] },
    variables: { input: { id: "1" } },
  });
  await settle();
}

beforeAll(() => {
  start();
});

beforeEach(() => {
  resetClient();
});

describe("a mutation Stash made itself", () => {
  it("asks the store for its galleries again when a gallery was saved", async () => {
    await settle();
    const before = reads();

    await mutate("GalleryUpdate");

    expect(
      reads(),
      "the badges, the details block and the shop row all read this store"
    ).toBeGreaterThan(before);
  });

  it("does not refetch for a write that cannot change the map", async () => {
    await settle();
    const before = reads();

    await mutate("ImageUpdate");
    await mutate("TagUpdate");

    expect(reads(), "a renamed image changes no gallery's custom fields").toBe(
      before
    );
  });
});
