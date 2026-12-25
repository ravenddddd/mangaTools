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
import {
  localPoint,
  tapAt,
  zoomColumnTo,
} from "../../src/features/lightbox/reader-input";
import { reader } from "../../src/features/lightbox/reader-state";

const IDS = ["401", "402", "403", "404", "405"];

const scaleOf = (view: HTMLElement): number | null => {
  const match = /scale\(([\d.]+)\)/.exec(view.style.transform || "");
  return match ? Number(match[1]) : null;
};

beforeEach(() => {
  resetClient();
});

describe("a tap on the page", () => {
  it("turns one page, and the click it sends turns nothing more", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();

    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });

    // The right third goes on in left-to-right reading.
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

  it("handles a touch that starts on the untransformed picture area", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();
    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });
    const display = view.parentElement as HTMLElement;

    display.dispatchEvent(pointer("pointerdown", { id: 1, x: 800, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 800, y: 300 }));
    await settle();
    expect(drawn(), "the tap still turns the page").toStrictEqual([
      "/image/402/image",
    ]);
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
  it("follows the reading direction", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();
    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });

    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 600, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 400, y: 300 }));
    await settle();
    expect(
      drawn(),
      "a leftward swipe advances in left-to-right reading"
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

    expect(scaleOf(view), "two taps zoom to the one zoom a gesture has").toBe(
      TOUCH_ZOOM
    );
    expect(drawn(), "and it is a zoom, not a page turn").toStrictEqual([
      "/image/401/image",
    ]);

    tap(view, 450, 300);
    tap(view, 450, 300);
    await settle();
    expect(scaleOf(view), "a second double tap is the fit again").toBe(1);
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

    expect(scaleOf(view), "two fingers zoom the pages").toBe(2);
    expect(
      world.box.lightbox.querySelector(".manga-reader-zoom"),
      "the header shows its reset zoom control"
    ).toBeTruthy();
  });

  it("relieves a pinch that hit the zoom ceiling", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();
    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });

    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 400, y: 300 }));
    view.dispatchEvent(pointer("pointerdown", { id: 2, x: 500, y: 300 }));
    document.dispatchEvent(pointer("pointermove", { id: 2, x: 2400, y: 300 }));
    expect(scaleOf(view), "clamped at the ceiling").toBe(8);
    document.dispatchEvent(pointer("pointermove", { id: 2, x: 700, y: 300 }));
    expect(
      scaleOf(view),
      "coming back inside the ceiling follows the fingers"
    ).toBe(3);
    document.dispatchEvent(pointer("pointermove", { id: 2, x: 1200, y: 300 }));
    expect(
      scaleOf(view),
      "and back at the ceiling at 8x the start spread"
    ).toBe(8);
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 400, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 2, x: 1200, y: 300 }));
    await settle();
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

describe("screen geometry with a transformed container", () => {
  it("maps a point into the untransformed page space", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();
    const view = world.container as HTMLElement;
    reader.view = { zoom: 2, x: 60, y: 40 };
    layOut(view, { left: -390, top: -260, width: 1800, height: 1200 });

    expect(localPoint(710, 340)).toStrictEqual({ x: 100, y: 0 });
  });

  it("uses the screen thirds rather than the transformed box", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();
    const view = world.container as HTMLElement;
    reader.view = { zoom: 2, x: 60, y: 0 };
    layOut(view, { left: -390, top: -300, width: 1800, height: 1200 });

    tapAt(world.box.lightbox, 780);
    await settle();

    expect(drawn()).toStrictEqual(["/image/402/image"]);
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
  const openColumn = async () => {
    const world = await startReader({
      galleryId: "81",
      ids: IDS,
      at: 1,
      mode: "scroll",
    });
    await settle();
    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 800, height: 600 });
    return { world, view };
  };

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

  it("keeps measuring against where the pinch began as the fingers move again", async () => {
    const { view } = await openColumn();

    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 400, y: 300 }));
    view.dispatchEvent(pointer("pointerdown", { id: 2, x: 500, y: 300 }));
    document.dispatchEvent(pointer("pointermove", { id: 1, x: 300, y: 300 }));
    document.dispatchEvent(pointer("pointermove", { id: 1, x: 200, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 200, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 2, x: 500, y: 300 }));
    await settle();

    expect(columnZoom()).toBeCloseTo(3, 2);
  });

  it("pans a zoomed column horizontally with one finger, without turning", async () => {
    const { view } = await openColumn();
    zoomColumnTo(2);
    await settle();
    const place = reader.place;
    view.scrollLeft = 100;

    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 500, y: 300 }));
    document.dispatchEvent(pointer("pointermove", { id: 1, x: 420, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 420, y: 300 }));
    await settle();

    expect(view.scrollLeft, "the column follows the finger sideways").toBe(180);
    expect(reader.place, "and the swipe turns no page").toBe(place);
  });

  it("keeps the column's place when the header resets the zoom", async () => {
    const { view } = await openColumn();
    zoomColumnTo(2.5);
    await settle();
    view.scrollTop = 160;

    const reset = document.querySelector(".manga-reader-zoom") as HTMLElement;
    expect(reset, "the header offers a reset while zoomed").toBeTruthy();
    reset.click();
    await settle();

    expect(columnZoom()).toBe(1);
    expect(view.scrollTop).toBeCloseTo(64, 1);
  });
});
