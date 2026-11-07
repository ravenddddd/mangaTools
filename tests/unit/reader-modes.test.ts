// @vitest-environment jsdom
/**
 * The reader's three ways of laying the pages out, as drawn.
 *
 * Ported from `tests/reader/04-screens.js`'s first assertions. The pairing
 * arithmetic is tested directly in `spreads.test.ts`; what needs a page is that
 * the mode reaches the drawing.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { startReader } from "../support/reader";

const IDS = ["701", "702", "703", "704", "705"];

beforeEach(() => {
  resetClient();
});

describe("how the pages are laid out", () => {
  it("draws one page at a time in single mode", async () => {
    const world = await startReader({ galleryId: "7", ids: IDS, at: 1 });
    expect(world.container).toBeTruthy();
    expect(world.drawn.length).toBe(1);
  });

  it("draws a pair when the mode is double", async () => {
    const world = await startReader({
      galleryId: "7",
      ids: IDS,
      at: 2,
      mode: "double",
    });
    expect(world.drawn.length).toBe(2);
  });
});
