// @vitest-environment jsdom
/**
 * Stash's own chevrons, under the reader.
 *
 * Ported from `tests/reader/05-input.js`. A click on one is a *screen*, where
 * Stash's own handler would move one page — the same screen, and it would look
 * like nothing happening.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { clickPage, drawn, settle, startReader } from "../support/reader";

const IDS = ["401", "402", "403", "404", "405"];

beforeEach(() => {
  resetClient();
});

describe("the chevrons", () => {
  it("turn a screen, and Stash's own handler never sees the click", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
    });

    const seen: string[] = [];
    document.addEventListener("click", () => seen.push("click"));

    world.box.navRight.click();
    await settle();

    expect(
      drawn(),
      "the pair after the cover, not one page of it"
    ).toStrictEqual(["/image/402/image", "/image/403/image"]);
    expect(seen, "the click never reaches Stash's own handler").toStrictEqual(
      []
    );

    world.box.navLeft.click();
    await settle();
    expect(drawn(), "the other chevron is the same").toStrictEqual([
      "/image/401/image",
    ]);
    expect(seen).toStrictEqual([]);
  });
});

describe("a click on a page", () => {
  it("turns it, as Stash's own image click does", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 2,
      mode: "double",
    });
    const page = () =>
      world.container?.querySelector(".manga-reader-spread img") as HTMLElement;

    clickPage(page(), 80);
    await settle();
    expect(
      drawn(),
      "the right half goes forward, like Stash's own image click"
    ).toStrictEqual(["/image/404/image", "/image/405/image"]);

    clickPage(page(), 10);
    await settle();
    expect(drawn(), "and the left half goes back").toStrictEqual([
      "/image/402/image",
      "/image/403/image",
    ]);
  });
});
