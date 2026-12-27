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
  keysAfter,
  layOut,
  layOutPage,
  pointer,
  settle,
  startReader,
} from "../support/reader";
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

/** A two-finger pinch starting at x 400/500, y 300; steps move a finger or assert */
const pinch = (
  view: HTMLElement,
  steps: ([1 | 2, number] | (() => void))[]
): void => {
  const xs: Record<1 | 2, number> = { 1: 400, 2: 500 };
  view.dispatchEvent(pointer("pointerdown", { id: 1, x: xs[1], y: 300 }));
  view.dispatchEvent(pointer("pointerdown", { id: 2, x: xs[2], y: 300 }));
  for (const step of steps) {
    if (typeof step === "function") {
      step();
      continue;
    }
    const [id, x] = step;
    xs[id] = x;
    document.dispatchEvent(pointer("pointermove", { id, x, y: 300 }));
  }
  document.dispatchEvent(pointer("pointerup", { id: 1, x: xs[1], y: 300 }));
  document.dispatchEvent(pointer("pointerup", { id: 2, x: xs[2], y: 300 }));
};

/** Opens the reader with its view and first page image laid out for tap tests */
const openTapView = async (at = 1, pageHeight = 600) => {
  const world = await startReader({ galleryId: "8", ids: IDS, at });
  await settle();
  const view = world.container as HTMLElement;
  layOut(view, { left: 0, top: 0, width: 900, height: 600 });
  layOutPage(view, { left: 0, top: 0, width: 900, height: pageHeight });
  return { world, view };
};

beforeEach(() => {
  resetClient();
});

describe("a tap on the page", () => {
  it("turns one page, and the click it sends turns nothing more", async () => {
    const { view } = await openTapView();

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
    const { view } = await openTapView();
    const display = view.parentElement as HTMLElement;

    display.dispatchEvent(pointer("pointerdown", { id: 1, x: 800, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 800, y: 300 }));
    await settle();
    expect(drawn(), "the tap still turns the page").toStrictEqual([
      "/image/402/image",
    ]);
  });

  it("goes back from the left third", async () => {
    const { view } = await openTapView(2);

    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 100, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 100, y: 300 }));
    await settle();

    expect(drawn()).toStrictEqual(["/image/401/image"]);
  });
});

describe("a tap outside the page", () => {
  const blankTap = (view: HTMLElement) => {
    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 800, y: 500 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 800, y: 500 }));
  };

  it("closes without the follow-up click reaching the page underneath", async () => {
    const { view } = await openTapView(1, 400);
    const under = document.createElement("button");
    const landed: string[] = [];
    under.addEventListener("click", () => landed.push("click"));
    document.body.appendChild(under);
    try {
      let prevented = false;
      const keys = await keysAfter(() => {
        blankTap(view);
        prevented = !under.dispatchEvent(
          new MouseEvent("click", { bubbles: true, cancelable: true })
        );
      });

      expect(keys, "a blank tap asks Stash to close").toStrictEqual(["Escape"]);
      expect(
        prevented,
        "the click is swallowed instead of clicking through"
      ).toBe(true);
      expect(landed).toStrictEqual([]);
      expect(drawn(), "and it does not turn the page").toStrictEqual([
        "/image/401/image",
      ]);
    } finally {
      under.remove();
    }
  });

  it("does nothing in fullscreen", async () => {
    const { world, view } = await openTapView(1, 400);
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: world.box.lightbox,
    });
    try {
      const keys = await keysAfter(() => blankTap(view));
      expect(keys).toStrictEqual([]);
      expect(drawn()).toStrictEqual(["/image/401/image"]);
    } finally {
      Reflect.deleteProperty(document, "fullscreenElement");
    }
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

describe("a pinch", () => {
  it("zooms about the point between the fingers", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();
    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });

    pinch(view, [[1, 300]]);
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

    pinch(view, [
      [2, 2400],
      () => {
        expect(scaleOf(view), "clamped at the ceiling").toBe(8);
      },
      [2, 700],
      () => {
        expect(
          scaleOf(view),
          "coming back inside the ceiling follows the fingers"
        ).toBe(3);
      },
      [2, 1200],
      () => {
        expect(
          scaleOf(view),
          "and back at the ceiling at 8x the start spread"
        ).toBe(8);
      },
    ]);
    await settle();
  });
});

describe("a drag on a zoomed page", () => {
  it("pans the pages and does not turn one", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();
    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });

    // Zoom first with a pinch, so there is something to pan.
    pinch(view, [[2, 600]]);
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

describe("a drag on an overflowing fit width screen", () => {
  it("pans the pages and does not turn one", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { fitMode: "width" },
    });
    await settle();
    const view = world.container as HTMLElement;
    Object.defineProperties(view, {
      clientWidth: { configurable: true, value: 900 },
      clientHeight: { configurable: true, value: 600 },
    });
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });
    const page = view.querySelector(".manga-reader-page") as HTMLElement;
    Object.defineProperties(page, {
      offsetWidth: { configurable: true, value: 900 },
      offsetHeight: { configurable: true, value: 1500 },
      offsetLeft: { configurable: true, value: 0 },
      offsetTop: { configurable: true, value: 0 },
    });
    const before = drawn();

    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 450, y: 300 }));
    document.dispatchEvent(pointer("pointermove", { id: 1, x: 450, y: 200 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 450, y: 200 }));
    await settle();

    expect(view.style.transform).toContain("translate(0px, -100px)");
    expect(drawn(), "the drag does not turn the page").toStrictEqual(before);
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
  const openColumn = async (profile?: Record<string, unknown>) => {
    const world = await startReader({
      galleryId: "81",
      ids: IDS,
      at: 1,
      mode: "scroll",
      profile,
    });
    await settle();
    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 800, height: 600 });
    return { world, view };
  };

  const dragColumn = async (view: HTMLElement) => {
    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 500, y: 300 }));
    document.dispatchEvent(pointer("pointermove", { id: 1, x: 420, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 420, y: 300 }));
    await settle();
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

    pinch(view, [[1, 300]]);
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

    pinch(view, [
      [1, 300],
      [1, 200],
    ]);
    await settle();

    expect(columnZoom()).toBeCloseTo(3, 2);
  });

  it("pans a zoomed column horizontally with one finger, without turning", async () => {
    const { view } = await openColumn();
    zoomColumnTo(2);
    await settle();
    const place = reader.place;
    view.scrollLeft = 100;

    await dragColumn(view);

    expect(view.scrollLeft, "the column follows the finger sideways").toBe(180);
    expect(reader.place, "and the swipe turns no page").toBe(place);
  });

  it("pans a wide original-fit column at zoom 1, without turning", async () => {
    const { view } = await openColumn({ fitMode: "original" });
    window.dispatchEvent(new Event("resize"));
    await settle();
    const place = reader.place;
    view.scrollLeft = 100;

    await dragColumn(view);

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
