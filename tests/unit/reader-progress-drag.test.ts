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
import { drawn, layOut, pointer, settle, startReader } from "../support/reader";

const IDS = ["401", "402", "403", "404", "405"];

const givePageWidth = (world: { container: HTMLElement | null }) => {
  const img = world.container?.querySelector(
    ".manga-reader-page img"
  ) as HTMLElement | null;
  if (!img) return;
  Object.defineProperty(img, "offsetWidth", {
    configurable: true,
    value: 800,
  });
  window.dispatchEvent(new Event("resize"));
};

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

  it("does not seek when the touch is cancelled", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();

    const track = world.box.lightbox.querySelector(
      ".manga-reader-progress-track"
    ) as HTMLElement;
    layOut(track, { left: 0, top: 0, width: 800, height: 16 });

    track.dispatchEvent(pointer("pointerdown", { id: 1, x: 0, y: 0 }));
    document.dispatchEvent(pointer("pointermove", { id: 1, x: 250, y: 0 }));
    document.dispatchEvent(pointer("pointermove", { id: 1, x: 700, y: 0 }));
    document.dispatchEvent(pointer("pointercancel", { id: 1, x: 700, y: 0 }));
    await settle(150);

    expect(drawn(), "the throttled final jump is dropped").toStrictEqual([
      "/image/402/image",
    ]);
  });

  it("follows only the finger that started the drag", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();

    const track = world.box.lightbox.querySelector(
      ".manga-reader-progress-track"
    ) as HTMLElement;
    layOut(track, { left: 0, top: 0, width: 800, height: 16 });

    track.dispatchEvent(pointer("pointerdown", { id: 1, x: 200, y: 0 }));
    track.dispatchEvent(pointer("pointerdown", { id: 2, x: 700, y: 0 }));
    document.dispatchEvent(pointer("pointermove", { id: 2, x: 700, y: 0 }));
    document.dispatchEvent(pointer("pointerup", { id: 2, x: 700, y: 0 }));
    await settle();
    expect(drawn(), "the second finger is ignored").toStrictEqual([
      "/image/402/image",
    ]);

    document.dispatchEvent(pointer("pointerup", { id: 1, x: 200, y: 0 }));
    await settle();
    expect(drawn()).toStrictEqual(["/image/402/image"]);
  });

  it("keeps a no-linger bar up while dragged off the track", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { progressIdleMs: 0 },
    });
    await settle();
    givePageWidth(world);
    await settle();

    const bar = world.box.lightbox.querySelector(
      ".manga-reader-progress"
    ) as HTMLElement;
    const track = bar.querySelector(
      ".manga-reader-progress-track"
    ) as HTMLElement;
    layOut(track, { left: 0, top: 0, width: 800, height: 16 });

    track.dispatchEvent(mouse("mousemove", 400));
    await settle();
    expect(bar.classList.contains("is-idle"), "the pointer brings it out").toBe(
      false
    );

    track.dispatchEvent(mouse("mousedown", 400));
    track.dispatchEvent(
      new MouseEvent("mouseout", {
        bubbles: true,
        relatedTarget: document.body,
      })
    );
    document.dispatchEvent(mouse("mousemove", 700));
    await settle();
    expect(
      bar.classList.contains("is-idle"),
      "it stays up while the drag is held outside the track"
    ).toBe(false);

    document.dispatchEvent(mouse("mouseup", 700));
    await settle();
    expect(
      bar.classList.contains("is-idle"),
      "and goes when the drag ends off the track"
    ).toBe(true);
  });
});
