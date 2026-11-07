// @vitest-environment jsdom
/**
 * What the reader does when something it needs is not there.
 *
 * Ported from `tests/reader/08-defensive.js`. The rule both cases share: a
 * reader that cannot tell where it is must not draw anything, and must say so —
 * and a header it cannot read is nothing to it at all.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { startReader } from "../support/reader";

const IDS = ["301", "302", "303"];

beforeEach(() => {
  document.body.innerHTML = "";
  resetClient();
  vi.restoreAllMocks();
});

describe("a gallery Stash cannot answer for", () => {
  it("is not drawn, and the failure is reported", async () => {
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    });

    const world = await startReader({
      galleryId: "9",
      ids: IDS,
      failReaderQuery: true,
    });

    expect(world.container, "nothing is drawn").toBeNull();
    expect(
      errors.some((line) => /could not read this gallery's pages/.test(line)),
      "and the failure is said out loud rather than passed over"
    ).toBe(true);
  });
});

describe("a header this plugin cannot read", () => {
  it("is nothing to the reader", async () => {
    // Several pages, and nothing that says "N / M" — the place comes from which
    // image is showing, and the counter is not read at all.
    const world = await startReader({
      galleryId: "11",
      ids: IDS,
      counterText: "1",
    });

    expect(world.drawn, "the pages are drawn all the same").toStrictEqual([
      "/image/301/image",
    ]);
  });
});
