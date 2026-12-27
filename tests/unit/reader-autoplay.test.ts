// @vitest-environment jsdom
/**
 * Auto-play: the header's play button, the screen-mode interval, and the column's
 * smooth auto-scroll.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import { answers } from "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import {
  drawn,
  holdGallery,
  pageQueries,
  settle,
  standaloneOptions,
  startReader,
  turn,
  type ReaderOptions,
} from "../support/reader";
import { settings } from "../../src/core/settings";
import {
  isAutoPlaying,
  stopAutoPlay,
} from "../../src/features/lightbox/autoplay";

const IDS = ["501", "502", "503", "504"];

const playButton = (world: Awaited<ReturnType<typeof startReader>>) =>
  world.box.lightbox.querySelector(".manga-reader-autoplay") as HTMLElement;

/** Holds every Element.animate() until the returned function resolves them. */
function holdAnimations(): () => void {
  const finishes: (() => void)[] = [];
  vi.spyOn(Element.prototype, "animate").mockImplementation(
    () =>
      ({
        cancel() {},
        finished: new Promise<void>((resolve) => {
          finishes.push(resolve);
        }),
      }) as unknown as Animation
  );
  return () => {
    for (const resolve of finishes.splice(0)) resolve();
  };
}

beforeEach(() => {
  resetClient();
});

afterEach(() => {
  stopAutoPlay();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("auto-play in the screen modes", () => {
  it("turns screens on the interval and stops at the end", async () => {
    const world = await startReader({
      galleryId: "50",
      ids: IDS.slice(0, 2),
      at: 1,
      mode: "single",
      profile: { autoPlayIntervalMs: 1000, animation: "none" },
    });
    expect(playButton(world).getAttribute("aria-label")).toBe(
      "Start auto-play"
    );

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      playButton(world).click();
      await vi.advanceTimersByTimeAsync(0);
      expect(isAutoPlaying()).toBe(true);
      expect(playButton(world).getAttribute("aria-label")).toBe(
        "Pause auto-play"
      );

      await vi.advanceTimersByTimeAsync(999);
      expect(drawn()).toStrictEqual(["/image/501/image"]);

      await vi.advanceTimersByTimeAsync(1);
      expect(drawn()).toStrictEqual(["/image/502/image"]);
      expect(playButton(world).getAttribute("aria-label")).toBe(
        "Pause auto-play"
      );

      await vi.advanceTimersByTimeAsync(1000);
      expect(drawn(), "the last screen is not skipped").toStrictEqual([
        "/image/502/image",
      ]);
      expect(isAutoPlaying(), "playback stops at the end").toBe(false);
      expect(playButton(world).getAttribute("aria-label")).toBe(
        "Start auto-play"
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("turns paired screens in double mode", async () => {
    const world = await startReader({
      galleryId: "55",
      ids: ["551", "552", "553", "554"],
      at: 1,
      mode: "double",
      profile: { autoPlayIntervalMs: 1000, animation: "none" },
    });

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      playButton(world).click();
      await vi.advanceTimersByTimeAsync(1000);
      expect(drawn()).toStrictEqual(["/image/552/image", "/image/553/image"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("pauses on a manual turn by default", async () => {
    const world = await startReader({
      galleryId: "58",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { autoPlayIntervalMs: 1000, animation: "none" },
    });

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      playButton(world).click();
      await vi.advanceTimersByTimeAsync(600);

      turn(world.box);
      await vi.advanceTimersByTimeAsync(0);
      expect(drawn()).toStrictEqual(["/image/502/image"]);
      expect(isAutoPlaying()).toBe(false);
      expect(playButton(world).getAttribute("aria-label")).toBe(
        "Start auto-play"
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("pauses on a manual zoom by default", async () => {
    const world = await startReader({
      galleryId: "59",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { autoPlayIntervalMs: 1000, animation: "none" },
    });
    const view = world.container as HTMLElement;

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      playButton(world).click();
      await vi.advanceTimersByTimeAsync(0);
      view.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY: -120,
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        })
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(isAutoPlaying()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("resets the countdown on a manual turn when pause is off", async () => {
    const world = await startReader({
      galleryId: "51",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: {
        autoPlayIntervalMs: 1000,
        animation: "none",
        pauseOnInteraction: false,
      },
    });

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      playButton(world).click();
      await vi.advanceTimersByTimeAsync(600);

      turn(world.box);
      await vi.advanceTimersByTimeAsync(0);
      expect(drawn()).toStrictEqual(["/image/502/image"]);
      expect(isAutoPlaying()).toBe(true);

      await vi.advanceTimersByTimeAsync(900);
      expect(
        drawn(),
        "the old timer was reset by the manual turn"
      ).toStrictEqual(["/image/502/image"]);

      await vi.advanceTimersByTimeAsync(100);
      expect(drawn()).toStrictEqual(["/image/503/image"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("waits for the arrival animation before starting the next countdown", async () => {
    const world = await startReader({
      galleryId: "56",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { autoPlayIntervalMs: 1000, animation: "fade" },
    });
    const finishAnimations = holdAnimations();

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      playButton(world).click();
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(1000);
      expect(drawn()).toStrictEqual(["/image/502/image"]);

      await vi.advanceTimersByTimeAsync(3000);
      expect(
        drawn(),
        "no turn happens while the animation is running"
      ).toStrictEqual(["/image/502/image"]);

      finishAnimations();
      await vi.advanceTimersByTimeAsync(0);

      await vi.advanceTimersByTimeAsync(999);
      expect(drawn(), "the interval starts after the animation").toStrictEqual([
        "/image/502/image",
      ]);
      await vi.advanceTimersByTimeAsync(1);
      expect(drawn()).toStrictEqual(["/image/503/image"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("waits for a running animation when play starts during it", async () => {
    const world = await startReader({
      galleryId: "57",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { autoPlayIntervalMs: 1000, animation: "fade" },
    });
    const finishAnimations = holdAnimations();

    try {
      turn(world.box);
      expect(drawn()).toStrictEqual(["/image/502/image"]);

      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      playButton(world).click();
      await vi.advanceTimersByTimeAsync(1000);
      expect(
        drawn(),
        "play does not schedule a turn while the animation is running"
      ).toStrictEqual(["/image/502/image"]);

      finishAnimations();
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(1000);
      expect(drawn()).toStrictEqual(["/image/503/image"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("pauses when the page becomes hidden", async () => {
    const world = await startReader({
      galleryId: "52",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { autoPlayIntervalMs: 1000, animation: "none" },
    });
    const original = Object.getOwnPropertyDescriptor(document, "hidden");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      playButton(world).click();
      await vi.advanceTimersByTimeAsync(0);
      expect(isAutoPlaying()).toBe(true);

      Object.defineProperty(document, "hidden", {
        configurable: true,
        value: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);

      expect(isAutoPlaying()).toBe(false);
      expect(playButton(world).getAttribute("aria-label")).toBe(
        "Start auto-play"
      );
    } finally {
      if (original) Object.defineProperty(document, "hidden", original);
      else delete (document as unknown as { hidden?: boolean }).hidden;
    }
  });

  it("shows the play button while the gallery is loading", async () => {
    const release = holdGallery();
    try {
      const world = await startReader({
        galleryId: "53",
        ids: IDS,
        at: 1,
        mode: "single",
      });
      const button = playButton(world);
      expect(
        button,
        "the play button is a static header control"
      ).not.toBeNull();
      button.click();
      await settle();
      expect(isAutoPlaying()).toBe(true);
      expect(playButton(world).getAttribute("aria-label")).toBe(
        "Pause auto-play"
      );
    } finally {
      release();
      await settle(150);
    }
  });
});

describe("auto-play in scroll mode", () => {
  const scrollWorld = async (
    profile: Record<string, unknown> = {},
    options: ReaderOptions = {}
  ) => {
    const world = await startReader({
      galleryId: "54",
      ids: ["541", "542", "543"],
      at: 1,
      mode: "scroll",
      profile,
      ...options,
    });
    const container = world.container as HTMLElement;
    Object.defineProperty(container, "scrollHeight", {
      configurable: true,
      value: 2000,
    });
    Object.defineProperty(container, "clientHeight", {
      configurable: true,
      value: 1000,
    });
    container.scrollTop = 0;
    return { world, container };
  };

  const stubFrames = () => {
    let callback: ((now: number) => void) | null = null;
    const raf = vi
      .spyOn(window, "requestAnimationFrame")
      .mockImplementation((next: FrameRequestCallback) => {
        callback = next as (now: number) => void;
        return 1;
      });
    const cancel = vi
      .spyOn(window, "cancelAnimationFrame")
      .mockImplementation(() => {
        callback = null;
      });
    return {
      run: (now: number) => callback?.(now),
      hasFrame: () => callback !== null,
      restore: () => {
        raf.mockRestore();
        cancel.mockRestore();
        // Flush an observer pass the test's DOM changes scheduled on the mock,
        // so the next test's reader is not stuck waiting for it.
        const pending = callback;
        callback = null;
        pending?.(16);
      },
    };
  };

  it("scrolls smoothly at the configured speed and stops at the bottom", async () => {
    const { world, container } = await scrollWorld({ autoScrollSpeed: 120 });
    const layer = container.querySelector(
      ".manga-reader-column"
    ) as HTMLElement;
    expect(layer).not.toBeNull();
    const frames = stubFrames();
    try {
      playButton(world).click();
      await Promise.resolve();
      expect(isAutoPlaying()).toBe(true);
      expect(frames.hasFrame()).toBe(true);

      frames.run(1000);
      expect(container.scrollTop).toBe(0);

      frames.run(1100);
      expect(container.scrollTop).toBe(12);

      frames.run(1105);
      expect(container.scrollTop).toBe(13);
      expect(
        layer.style.transform,
        "the sub-pixel remainder moves the column layer"
      ).toContain("0.4px");

      container.scrollTop = 1000;
      frames.run(1150);
      expect(isAutoPlaying()).toBe(false);
      expect(layer.style.transform).toBe("");
      await settle();
      expect(playButton(world).getAttribute("aria-label")).toBe(
        "Start auto-play"
      );
    } finally {
      frames.restore();
    }
  });

  it("keeps scrolling at slow speeds when the browser rounds scrollTop", async () => {
    const { world, container } = await scrollWorld({ autoScrollSpeed: 60 });
    const layer = container.querySelector(
      ".manga-reader-column"
    ) as HTMLElement;
    let stored = 0;
    Object.defineProperty(container, "scrollTop", {
      configurable: true,
      get: () => Math.round(stored),
      set: (value: number) => {
        stored = Math.round(Number(value) || 0);
      },
    });
    const frames = stubFrames();
    try {
      playButton(world).click();
      await Promise.resolve();
      expect(frames.hasFrame()).toBe(true);

      frames.run(1000);
      // A high-refresh display: 8ms frames at 60 px/s are sub-pixel per frame,
      // and the browser rounds each scrollTop assignment to a whole pixel.
      for (let t = 1008; t <= 1080; t += 8) frames.run(t);
      expect(container.scrollTop).toBeGreaterThanOrEqual(4);
      expect(layer.style.transform).toContain("0.2px");
    } finally {
      frames.restore();
    }
  });

  it("pauses on a manual wheel scroll", async () => {
    const { world, container } = await scrollWorld();
    const frames = stubFrames();
    try {
      playButton(world).click();
      await Promise.resolve();
      expect(isAutoPlaying()).toBe(true);

      container.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY: 120,
          bubbles: true,
          cancelable: true,
        })
      );
      await Promise.resolve();
      expect(isAutoPlaying()).toBe(false);
      expect(playButton(world).getAttribute("aria-label")).toBe(
        "Start auto-play"
      );
    } finally {
      frames.restore();
    }
  });

  it("pauses on a manual turn", async () => {
    const { world } = await scrollWorld();
    const frames = stubFrames();
    try {
      playButton(world).click();
      await Promise.resolve();
      expect(isAutoPlaying()).toBe(true);

      world.box.navRight.click();
      await Promise.resolve();
      expect(isAutoPlaying()).toBe(false);
    } finally {
      frames.restore();
    }
  });

  it("pauses when the next page chunk fails", async () => {
    const previous = settings.readerTakeover;
    settings.readerTakeover = "everything";
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { world, container } = await scrollWorld(
        { autoScrollSpeed: 120 },
        standaloneOptions(1, 2, 4)
      );
      container.scrollTop = 1000;
      answers.failPageQueries = true;

      const frames = stubFrames();
      try {
        playButton(world).click();
        await Promise.resolve();
        expect(isAutoPlaying()).toBe(true);
        frames.run(1000);
        frames.run(1200);
        await settle();

        expect(isAutoPlaying(), "a failed next chunk stops playback").toBe(
          false
        );
        expect(playButton(world).getAttribute("aria-label")).toBe(
          "Start auto-play"
        );
        expect(pageQueries().length, "the failed chunk is not retried").toBe(1);
        expect(error).toHaveBeenCalledWith(
          "[mangaReader] could not load the next page chunk:",
          expect.any(Error)
        );
      } finally {
        frames.restore();
      }
    } finally {
      settings.readerTakeover = previous;
    }
  });

  it("yields to manual scrolling briefly when pause is off", async () => {
    const { world, container } = await scrollWorld({
      autoScrollSpeed: 120,
      pauseOnInteraction: false,
    });
    const frames = stubFrames();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      playButton(world).click();
      await vi.advanceTimersByTimeAsync(0);
      frames.run(1000);
      frames.run(1100);
      expect(container.scrollTop).toBe(12);

      container.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY: 120,
          bubbles: true,
          cancelable: true,
        })
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(isAutoPlaying(), "manual scrolling does not stop playback").toBe(
        true
      );
      expect(
        frames.hasFrame(),
        "the loop yields while the reader scrolls"
      ).toBe(false);

      await vi.advanceTimersByTimeAsync(299);
      expect(frames.hasFrame()).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(frames.hasFrame(), "and resumes after the idle window").toBe(true);
    } finally {
      vi.useRealTimers();
      frames.restore();
    }
  });
});
