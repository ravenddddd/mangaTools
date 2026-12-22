// @vitest-environment jsdom
/**
 * Stash's own chevrons, under the reader.
 *
 * Ported from `tests/reader/05-input.js`. A click on one is a *screen*, where
 * Stash's own handler would move one page — the same screen, and it would look
 * like nothing happening.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import {
  clickPage,
  drawn,
  layOutFlip,
  settle,
  startReader,
  turn,
} from "../support/reader";

const IDS = ["401", "402", "403", "404", "405"];
const LEFT_CLICK_X = 300;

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

  it("consume clicks at the first and last screen", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const seen: string[] = [];
    document.addEventListener("click", () => seen.push("click"));

    world.box.navLeft.click();
    await settle();
    expect(seen, "Stash does not see the first-screen click").toStrictEqual([]);

    turn(world.box, IDS.length - 1);
    await settle();
    world.box.navRight.click();
    await settle();
    expect(seen, "nor the last-screen click").toStrictEqual([]);
  });

  it("turns immediately when a nav button is clicked during an animation", async () => {
    const pending = new Promise<void>(() => {});
    const animate = vi.spyOn(Element.prototype, "animate").mockImplementation(
      () =>
        ({
          cancel() {},
          finished: pending,
        }) as unknown as Animation
    );
    try {
      const world = await startReader({
        galleryId: "8",
        ids: IDS,
        at: 1,
        mode: "double",
      });
      world.box.navRight.click();
      world.box.navRight.click();
      await settle();
      expect(
        drawn(),
        "the second click replaces the running turn at once"
      ).toStrictEqual(["/image/404/image", "/image/405/image"]);
    } finally {
      animate.mockRestore();
    }
  });
});

describe("a click on a page", () => {
  it("turns a pair by the image clicked, whichever half was clicked", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 2,
      mode: "double",
    });
    const pages = () =>
      Array.from(
        world.container?.querySelectorAll(
          ".manga-reader-spread .manga-reader-page img"
        ) ?? []
      ) as HTMLElement[];

    clickPage(pages()[1], 10);
    await settle();
    expect(
      drawn(),
      "the right image goes forward even when its left half is clicked"
    ).toStrictEqual(["/image/404/image", "/image/405/image"]);

    clickPage(pages()[0], 80);
    await settle();
    expect(
      drawn(),
      "and the left image goes back even when its right half is clicked"
    ).toStrictEqual(["/image/402/image", "/image/403/image"]);
  });

  it("treats a click on a hidden turning page as a page, not letterbox", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 2,
      mode: "double",
    });
    const view = world.container as HTMLElement;
    const restore = layOutFlip(view, [
      { x: 173.5, y: 0, w: 545.5, h: 763 },
      { x: 721, y: 0, w: 545.5, h: 763 },
    ]);
    const keys: string[] = [];
    const onKey = (event: KeyboardEvent) => keys.push(event.key);
    document.addEventListener("keydown", onKey);
    try {
      view.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          clientX: LEFT_CLICK_X,
          clientY: 100,
        })
      );
      await settle();
      expect(keys, "the lightbox is not closed").toStrictEqual([]);
      expect(drawn(), "the left image turns back").toStrictEqual([
        "/image/401/image",
      ]);
    } finally {
      restore();
      document.removeEventListener("keydown", onKey);
    }
  });

  it("keeps the half-click rule for a lone page", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 2,
      mode: "single",
    });
    const page = () =>
      world.container?.querySelector(".manga-reader-spread img") as HTMLElement;

    clickPage(page(), 80);
    await settle();
    expect(drawn()).toStrictEqual(["/image/403/image"]);

    clickPage(page(), 10);
    await settle();
    expect(drawn()).toStrictEqual(["/image/402/image"]);
  });
});
