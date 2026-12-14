// @vitest-environment jsdom
/**
 * A tap on the page, and the click the browser sends after it.
 *
 * Ported from the wiring block of `tests/reader/20-touch.js`. The decisions are
 * pinned in `touch.test.ts`; this is what a finger on the page actually does —
 * and the part that is easy to get wrong: the click that follows a tap must not
 * turn a second page.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import {
  clickPage,
  drawn,
  layOut,
  pointer,
  settle,
  startReader,
} from "../support/reader";
import { TOUCH_ZOOM } from "../../src/features/lightbox/input/touch";
import { columnZoom } from "../../src/features/lightbox/layout/scroll";

const IDS = ["401", "402", "403", "404", "405"];

beforeEach(() => {
  resetClient();
});

describe("a tap on the page", () => {
  it("turns one page, and the click it sends turns nothing more", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();

    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });

    // The right third goes on.
    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 800, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 800, y: 300 }));
    await settle();
    expect(drawn(), "the tap turned the page").toStrictEqual([
      "/image/402/image",
    ]);

    // The browser sends a click after every touch. It is not a second turn — and
    // it is a click *on the page*, so the guard is what stops it, not the letterbox
    // branch that a click on the container would take.
    const keys: string[] = [];
    document.addEventListener("keydown", (event) => keys.push(event.key));
    const img = view.querySelector(".manga-reader-spread img") as HTMLElement;
    clickPage(img, 800, 100);
    await settle();
    expect(drawn(), "and its click does not turn again").toStrictEqual([
      "/image/402/image",
    ]);
    expect(
      keys,
      "and it is not taken for a click on the letterbox"
    ).toStrictEqual([]);
  });

  it("goes back from the left third", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 2 });
    await settle();

    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });

    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 100, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 100, y: 300 }));
    await settle();

    expect(drawn()).toStrictEqual(["/image/401/image"]);
  });
});

describe("a swipe", () => {
  it("turns forwards to the left and back to the right", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();
    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });

    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 600, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 400, y: 300 }));
    await settle();
    expect(
      drawn(),
      "a swipe to the left is the page flicked away"
    ).toStrictEqual(["/image/402/image"]);

    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 400, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 600, y: 300 }));
    await settle();
    expect(drawn(), "…and the other way").toStrictEqual(["/image/401/image"]);
  });
});

describe("a double tap", () => {
  const tap = (view: HTMLElement, x: number, y: number) => {
    view.dispatchEvent(pointer("pointerdown", { id: 1, x, y }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x, y }));
  };

  it("zooms to the gesture's own zoom, and again puts the pages back", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();
    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });

    // The middle third: a single tap there does nothing, which is what makes the
    // second one a double tap rather than a page turn.
    tap(view, 450, 300);
    tap(view, 450, 300);
    await settle();

    const scale = /scale\(([\d.]+)\)/.exec(view.style.transform || "");
    expect(scale, "two taps zoom the pages").toBeTruthy();
    expect(
      Number(scale?.[1]),
      "to the one zoom a gesture has, about the place tapped"
    ).toBe(TOUCH_ZOOM);
    expect(drawn(), "and it is a zoom, not a page turn").toStrictEqual([
      "/image/401/image",
    ]);

    tap(view, 450, 300);
    tap(view, 450, 300);
    await settle();
    expect(
      /scale\(1\)/.test(view.style.transform || ""),
      "a second double tap is the fit again"
    ).toBe(true);
  });
});

describe("a pinch", () => {
  it("zooms about the point between the fingers", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();
    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });

    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 400, y: 300 }));
    view.dispatchEvent(pointer("pointerdown", { id: 2, x: 500, y: 300 }));
    document.dispatchEvent(pointer("pointermove", { id: 1, x: 300, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 300, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 2, x: 500, y: 300 }));
    await settle();

    const scale = /scale\(([\d.]+)\)/.exec(view.style.transform || "");
    expect(scale, "two fingers zoom the pages").toBeTruthy();
    expect(Number(scale?.[1]), "by the ratio the fingers spread").toBe(2);
  });
});

describe("a drag on a zoomed page", () => {
  it("pans the pages and does not turn one", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();
    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });

    // Zoom first, so there is something to pan.
    for (let i = 0; i < 2; i++) {
      view.dispatchEvent(pointer("pointerdown", { id: 1, x: 450, y: 300 }));
      document.dispatchEvent(pointer("pointerup", { id: 1, x: 450, y: 300 }));
    }
    await settle();
    const before = drawn();

    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 400, y: 300 }));
    document.dispatchEvent(pointer("pointermove", { id: 1, x: 460, y: 340 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 460, y: 340 }));
    await settle();

    expect(
      view.style.transform,
      "the pages follow the finger, as they follow a mouse"
    ).toContain("translate(60px, 40px)");
    expect(
      drawn(),
      "and the release is a pan, not a page turn — though it was far enough to be a swipe"
    ).toStrictEqual(before);
  });
});

describe("the bar", () => {
  it("takes a finger, which is a jump to the page there", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();

    const track = document.querySelector(
      ".manga-reader-progress-track"
    ) as HTMLElement;
    expect(track, "the progress bar is drawn").toBeTruthy();
    layOut(track, { left: 0, top: 0, width: 800, height: 16 });

    track.dispatchEvent(pointer("pointerdown", { id: 1, x: 400, y: 0 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 400, y: 0 }));
    await settle();

    expect(drawn(), "the middle of the line is the middle page").toStrictEqual([
      "/image/403/image",
    ]);
  });
});

describe("a pinch on the column", () => {
  it("zooms it the wheel's way, by drawing the pages wider", async () => {
    const world = await startReader({
      galleryId: "81",
      ids: IDS,
      at: 1,
      mode: "scroll",
    });
    await settle();
    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 800, height: 600 });

    // The mode is turned off and on again with the box measured: the column gets
    // its plan from the measurement, and the first pass was drawn before it.
    (
      document.querySelector("#manga-reader-single-page") as HTMLElement
    ).click();
    await settle();
    (document.querySelector("#manga-reader-scroll") as HTMLElement).click();
    await settle();

    const row = () =>
      view.querySelector(".manga-reader-scroll-page") as HTMLElement;
    const wide = Number.parseFloat(row().style.width);

    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 400, y: 300 }));
    view.dispatchEvent(pointer("pointerdown", { id: 2, x: 500, y: 300 }));
    document.dispatchEvent(pointer("pointermove", { id: 1, x: 300, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 300, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 2, x: 500, y: 300 }));
    await settle();

    expect(
      columnZoom(),
      "the column's zoom is the ratio the fingers spread"
    ).toBeCloseTo(2, 2);
    expect(
      Number.parseFloat(row().style.width),
      "and the pages are drawn wider, which is what zooming a scroll box means"
    ).toBeCloseTo(wide * 2, 1);
  });
});
