// @vitest-environment jsdom
/**
 * Dragging the bar.
 *
 * Ported from the drag assertions of `tests/reader/13-progress.js`. The handle
 * follows the pointer, and letting go lands on the page nearest to where it was
 * — the arithmetic is pinned in `progress.test.ts`; this is the wiring.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { drawn, layOut, settle, startReader } from "../support/reader";

const IDS = ["401", "402", "403", "404", "405"];

const mouse = (type: string, clientX: number) =>
  new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX });

beforeEach(() => {
  resetClient();
});

describe("dragging the bar", () => {
  it("moves the handle with the pointer, and lands on the nearest page", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();

    const track = world.box.lightbox.querySelector(
      ".manga-reader-progress-track"
    ) as HTMLElement;
    expect(track).toBeTruthy();
    layOut(track, { left: 0, top: 0, width: 800, height: 16 });

    track.dispatchEvent(mouse("mousedown", 400));
    await settle();
    track.dispatchEvent(mouse("mousemove", 400));
    document.dispatchEvent(mouse("mouseup", 400));
    await settle();

    // Halfway along five pages is the third: the marks run 0, 1/4 … 1.
    expect(drawn()).toStrictEqual(["/image/403/image"]);
  });

  it("lands on the last page at the very end of the line", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();

    const track = world.box.lightbox.querySelector(
      ".manga-reader-progress-track"
    ) as HTMLElement;
    layOut(track, { left: 0, top: 0, width: 800, height: 16 });

    track.dispatchEvent(mouse("mousedown", 800));
    document.dispatchEvent(mouse("mouseup", 800));
    await settle();

    expect(drawn()).toStrictEqual(["/image/405/image"]);
  });
});
