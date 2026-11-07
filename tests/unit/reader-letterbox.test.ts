// @vitest-environment jsdom
/**
 * The space around the pages.
 *
 * Ported from `tests/reader/05-input.js`. Stash closes its lightbox when a click
 * reaches the slide the pages sit in, and every bit of that slide is behind this
 * plugin's container — so the click is turned back into what Stash would have
 * done with it, which is Escape.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { settle, startReader } from "../support/reader";

const IDS = ["401", "402", "403", "404", "405"];

beforeEach(() => {
  resetClient();
});

describe("the letterbox", () => {
  it("asks Stash to close, and nothing else sees the click", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
    });

    const keys: string[] = [];
    const clicks: string[] = [];
    document.addEventListener("keydown", (event) => keys.push(event.key));
    document.addEventListener("click", () => clicks.push("click"));

    world.container?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
    await settle();

    expect(keys, "a click on the letterbox asks Stash to close").toStrictEqual([
      "Escape",
    ]);
    expect(clicks, "and nothing else sees it").toStrictEqual([]);
  });
});
