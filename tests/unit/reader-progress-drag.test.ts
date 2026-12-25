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
import {
  drawn,
  keysAfter,
  layOut,
  pointer,
  settle,
  startReader,
} from "../support/reader";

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

const mouse = (type: string, clientX: number, clientY = 0) =>
  new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX,
    clientY,
  });

const LONG_IDS = Array.from({ length: 200 }, (_, index) =>
  String(1000 + index)
);
const CHAPTER_PAGE = 100;
const CHAPTER_ID = LONG_IDS[CHAPTER_PAGE];
const LONG_CHAPTERS = JSON.stringify({
  v: 1,
  chapters: [{ title: "Chapter", files: [CHAPTER_ID], images: [CHAPTER_ID] }],
});
const pageUrl = (index: number) => "/image/" + LONG_IDS[index] + "/image";

/** A long single-page book with one chapter tick, laid out at 800px */
async function chapterTickBar() {
  const world = await startReader({
    galleryId: "9",
    ids: LONG_IDS,
    at: 1,
    customFields: { "plugin.mangaTools.chapters": LONG_CHAPTERS },
  });
  await settle();

  const bar = world.box.lightbox.querySelector(
    ".manga-reader-progress"
  ) as HTMLElement;
  const track = bar.querySelector(
    ".manga-reader-progress-track"
  ) as HTMLElement;
  const tick = bar.querySelector(".manga-reader-progress-node") as HTMLElement;
  layOut(track, { left: 0, top: 0, width: 800, height: 16 });
  expect(tick.dataset.at, "the tick marks the chapter's first page").toBe(
    String(CHAPTER_PAGE)
  );
  return { track, tick };
}

interface PressInput {
  down: (x: number) => MouseEvent;
  move: (x: number) => MouseEvent;
  up: (x: number) => MouseEvent;
}

/** Mouse and finger presses, which reach the bar through different events */
const PRESS_INPUTS: [string, PressInput][] = [
  [
    "mouse",
    {
      down: (x) => mouse("mousedown", x),
      move: (x) => mouse("mousemove", x),
      up: (x) => mouse("mouseup", x),
    },
  ],
  [
    "finger",
    {
      down: (x) => pointer("pointerdown", { id: 1, x, y: 0 }),
      move: (x) => pointer("pointermove", { id: 1, x, y: 0 }),
      up: (x) => pointer("pointerup", { id: 1, x, y: 0 }),
    },
  ],
];

beforeEach(() => {
  resetClient();
});

describe("clicking the bar", () => {
  it("lands on the clicked page despite a few pixels of drift", async () => {
    const { track } = await chapterTickBar();

    track.dispatchEvent(mouse("mousedown", 402));
    await settle();
    expect(drawn()).toStrictEqual([pageUrl(CHAPTER_PAGE)]);

    document.dispatchEvent(mouse("mousemove", 405));
    document.dispatchEvent(mouse("mouseup", 405));
    await settle();

    expect(drawn()).toStrictEqual([pageUrl(CHAPTER_PAGE)]);
  });
});

describe("clicking a chapter tick", () => {
  it.each(
    PRESS_INPUTS
  )("lands on the chapter's page despite a %s click's drift", async (_name, input) => {
    const { tick } = await chapterTickBar();

    // The tick sits near 402px; three pixels right is already enough for the
    // pointer's own page arithmetic to round to the next page.
    tick.dispatchEvent(input.down(402));
    await settle();
    expect(drawn()).toStrictEqual([pageUrl(CHAPTER_PAGE)]);

    document.dispatchEvent(input.move(405));
    document.dispatchEvent(input.up(405));
    await settle();

    expect(drawn()).toStrictEqual([pageUrl(CHAPTER_PAGE)]);
  });

  it("still starts a drag once the pointer moves off the tick", async () => {
    const { tick } = await chapterTickBar();

    tick.dispatchEvent(mouse("mousedown", 402));
    document.dispatchEvent(mouse("mousemove", 405));
    document.dispatchEvent(mouse("mousemove", 700));
    document.dispatchEvent(mouse("mouseup", 700));
    await settle();

    const expected = Math.round((700 / 800) * (LONG_IDS.length - 1));
    expect(drawn()).toStrictEqual([pageUrl(expected)]);
  });
});

describe("dragging the column's bar", () => {
  it("scrolls to the dragged fraction and follows the scroll offset", async () => {
    const world = await startReader({
      galleryId: "10",
      ids: IDS,
      at: 1,
      mode: "scroll",
    });
    await settle();

    const view = world.container as HTMLElement;
    Object.defineProperty(view, "scrollHeight", {
      configurable: true,
      value: 5000,
    });
    Object.defineProperty(view, "clientHeight", {
      configurable: true,
      value: 1000,
    });

    const track = world.box.lightbox.querySelector(
      ".manga-reader-progress-track"
    ) as HTMLElement;
    layOut(track, { left: 0, top: 0, width: 16, height: 800 });

    track.dispatchEvent(mouse("mousedown", 8, 400));
    expect(view.scrollTop).toBe(2000);

    document.dispatchEvent(mouse("mousemove", 8, 600));
    expect(view.scrollTop).toBe(3000);

    document.dispatchEvent(mouse("mouseup", 8, 600));
    await settle();

    const thumb = world.box.lightbox.querySelector(
      ".manga-reader-progress-thumb"
    ) as HTMLElement;
    expect(view.scrollTop).toBe(3000);
    expect(Number.parseFloat(thumb.style.top)).toBeCloseTo(75, 2);

    view.scrollTop = 1000;
    view.dispatchEvent(new Event("scroll"));
    await settle();
    expect(Number.parseFloat(thumb.style.top)).toBeCloseTo(25, 2);
  });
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

  it("does not close the lightbox when a column drag ends over blank space", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "scroll",
    });
    await settle();

    const display = world.container?.parentElement as HTMLElement;
    const track = world.box.lightbox.querySelector(
      ".manga-reader-progress-track"
    ) as HTMLElement;
    layOut(track, { left: 0, top: 0, width: 16, height: 800 });

    track.dispatchEvent(mouse("mousedown", 0, 400));
    document.dispatchEvent(mouse("mousemove", 0, 450));
    document.dispatchEvent(mouse("mouseup", 0, 450));

    const keys = await keysAfter(() =>
      display.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          clientX: 0,
          clientY: 450,
        })
      )
    );
    expect(
      keys,
      "the click that follows the drag is not a blank click"
    ).toStrictEqual([]);

    await settle();
    const normal = await keysAfter(() =>
      display.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          clientX: 0,
          clientY: 450,
        })
      )
    );
    expect(
      normal,
      "a later click on the blank space still closes it"
    ).toStrictEqual(["Escape"]);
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
