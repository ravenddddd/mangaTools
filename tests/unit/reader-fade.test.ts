// @vitest-environment jsdom
/**
 * Screen arrival animations: fade and slide, and the reduced-motion skip.
 * their system for less motion does not get it.
 *
 * Ported from `tests/reader/06-fade.js`. Decoration only: what is pinned is that
 * the animation is asked for when it is wanted, and not when it is not.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answers } from "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import {
  drawn,
  layOutFlip,
  press,
  settle,
  startReader,
  turn,
  type FlipBox,
  type ReaderOptions,
} from "../support/reader";
import {
  DEFAULT_DURATION,
  parseReaderSettings,
} from "../../src/core/settings/reader";
import { settings } from "../../src/core/settings";
import { deactivate } from "../../src/features/lightbox/reader-render";

const IDS = ["401", "402", "403", "404", "405"];
const FLIP_IDS = ["401", "402", "403", "404", "405", "406", "407"];
const LEFT_BOX: FlipBox = { x: 173.5, y: 0, w: 545.5, h: 763 };
const RIGHT_BOX: FlipBox = { x: 721, y: 0, w: 545.5, h: 763 };
const layoutRestores: (() => void)[] = [];
const flipOverlay = () =>
  document.querySelector(".manga-reader-flip-overlay") as HTMLElement | null;

function fakeGl(
  canvas: HTMLCanvasElement,
  isLost: () => boolean = () => false
): unknown {
  const base: Record<string, unknown> = {
    canvas: { width: canvas.width || 1, height: canvas.height || 1 },
    isContextLost: isLost,
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getAttribLocation: () => 0,
    getUniformLocation: () => ({}),
    createShader: () => ({}),
    createProgram: () => ({}),
    createTexture: () => ({}),
    createBuffer: () => ({}),
  };
  return new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      if (typeof prop === "string" && prop === prop.toUpperCase()) return 1;
      return () => undefined;
    },
  });
}

function fake2d(canvas: HTMLCanvasElement): unknown {
  return new Proxy({ canvas, filter: "none" } as Record<string, unknown>, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      if (prop === "createLinearGradient") {
        return () => ({ addColorStop: () => undefined });
      }
      return () => undefined;
    },
  });
}

/** Stubs both canvas contexts and returns the offscreen 2D canvases created. */
function stubCanvasContexts(
  isLost: () => boolean = () => false
): Set<HTMLCanvasElement> {
  vi.stubGlobal("CanvasRenderingContext2D", class {});
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(
    1000
  );
  vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(
    1500
  );
  const offscreen = new Set<HTMLCanvasElement>();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement, type: string) {
      if (type === "webgl") return fakeGl(this, isLost);
      offscreen.add(this);
      return fake2d(this);
    } as unknown as HTMLCanvasElement["getContext"]
  );
  return offscreen;
}

const calls = () =>
  (Element.prototype.animate as unknown as { mock?: { calls: unknown[][] } })
    .mock?.calls ?? [];

const durations = () =>
  calls().map(
    (call) => (call[1] as { duration?: number } | undefined)?.duration
  );

const animated = () => calls().length;

async function openUnanimated(options: ReaderOptions) {
  const before = animated();
  const world = await startReader(options);
  expect(animated() - before, "the opening screen is not animated in").toBe(0);
  return world;
}

async function openAndTurn(options: ReaderOptions) {
  const world = await openUnanimated(options);
  turn(world.box);
  await settle();
  return world;
}

beforeEach(() => {
  resetClient();
  // A case that turns the animation off leaves it off for the next one unless it
  // is put back here.
  settings.readerSettings = parseReaderSettings(null);
  vi.spyOn(Element.prototype, "animate").mockImplementation(
    () => ({ cancel() {}, finished: Promise.resolve() }) as unknown as Animation
  );
});

afterEach(() => {
  for (const restore of layoutRestores.splice(0)) restore();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  // The setup's own matchMedia, put back for the next file in this one.
  (window as { matchMedia?: unknown }).matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  });
});

describe("screen arrival animations", () => {
  it("animates a turn, not the screen that opens the lightbox", async () => {
    await openAndTurn({ galleryId: "8", ids: IDS, at: 1, mode: "single" });

    expect(animated(), "the turn was animated in, once").toBe(1);
    const [keyframes, options] = calls()[0] as [
      { opacity: number }[],
      { duration?: number },
    ];
    expect(keyframes).toStrictEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(options.duration).toBe(DEFAULT_DURATION.fade);
  });

  it("does not animate a reading-mode switch", async () => {
    const world = await openUnanimated({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "scroll",
    });
    const before = animated();
    (
      world.box.lightbox.querySelector(
        "#manga-reader-single-page"
      ) as HTMLElement
    ).click();
    await settle();
    expect(animated() - before, "the re-laid screen arrives at once").toBe(0);
    expect(drawn()).toStrictEqual(["/image/401/image"]);
  });

  it("does not animate a re-laid double screen", async () => {
    const world = await openUnanimated({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
      profile: { animation: "flip" },
    });
    const before = animated();
    (
      world.box.lightbox.querySelector(
        "#manga-reader-cover-alone"
      ) as HTMLElement
    ).click();
    await settle();
    expect(animated() - before, "re-pairing is not a page turn").toBe(0);
    expect(flipOverlay()).toBeNull();
  });

  it("does not animate a gallery re-read", async () => {
    await openUnanimated({ galleryId: "94", ids: IDS, at: 1 });
    answers.readerImageCount = 4;
    const before = animated();
    await startReader({
      galleryId: "94",
      ids: IDS.slice(0, 4),
      at: 1,
      marked: true,
    });
    await settle(200);
    expect(animated() - before, "a refreshed screen arrives at once").toBe(0);
    expect(drawn()).toStrictEqual(["/image/401/image"]);
  });

  it("uses each animation's own configured duration", async () => {
    await openAndTurn({
      galleryId: "89",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { animation: "fade", duration: { fade: 600 } },
    });
    expect(durations()[0]).toBe(600);

    await openUnanimated({
      galleryId: "90",
      ids: IDS,
      at: 2,
      mode: "single",
      profile: { animation: "slide", duration: { slide: 450 } },
    });
    const before = calls().length;
    press("ArrowLeft");
    await settle();
    expect(durations().slice(before)).toStrictEqual([450, 450]);
  });

  it("is skipped when the reader has turned it off", async () => {
    await openAndTurn({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { animation: "none" },
    });
    expect(animated(), "no animation was asked for").toBe(0);
  });

  it("is skipped for a reader who asked their system for less motion", async () => {
    (window as { matchMedia?: unknown }).matchMedia = (query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    });

    await openAndTurn({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { animation: "fade" },
    });
    expect(animated(), "decoration does not overrule the system").toBe(0);
  });

  it("slides a forward screen in from the reading side", async () => {
    await openAndTurn({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { animation: "slide" },
    });
    const [forward] = calls()[0] as [{ transform?: string }[]];
    expect(
      forward[0]?.transform,
      "a forward turn comes from the right"
    ).toContain("translateX(100%)");

    const before = calls().length;
    press("ArrowLeft");
    const outgoing = document.querySelector(".manga-reader-outgoing");
    expect(outgoing, "the old screen is still there to slide out").toBeTruthy();
    await settle();
    expect(outgoing?.isConnected, "and is removed once its slide is done").toBe(
      false
    );
    const slid = calls().slice(before);
    expect(slid.length, "the old and new screens both animate").toBe(2);
    const enter = slid[0]?.[0] as { transform?: string }[] | undefined;
    const exit = slid[1]?.[0] as { transform?: string }[] | undefined;
    expect(
      enter?.[0]?.transform,
      "a backward turn comes from the left"
    ).toContain("translateX(-100%)");
    expect(
      exit?.[1]?.transform,
      "and the old screen leaves to the right"
    ).toContain("translateX(100%)");
  });

  it("mirrors the slide for right-to-left reading", async () => {
    await openAndTurn({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { animation: "slide", direction: "rtl" },
    });
    const [keyframes] = calls()[0] as [{ transform?: string }[]];
    expect(keyframes[0]?.transform).toContain("translateX(-100%)");
  });

  it("falls back to a fade when the page sizes differ too much", async () => {
    const world = await openUnanimated({
      galleryId: "92",
      ids: FLIP_IDS,
      at: 2,
      mode: "double",
      profile: { animation: "flip" },
    });
    const view = world.container as HTMLElement;
    layoutRestores.push(
      layOutFlip(view, [LEFT_BOX, RIGHT_BOX], {
        boxFor: (page, index) => {
          const src = page.querySelector("img")?.getAttribute("src") || "";
          const changed = src.includes("404") || src.includes("405");
          const base = index === 0 ? LEFT_BOX : RIGHT_BOX;
          return changed ? { ...base, w: base.w * 0.8 } : base;
        },
      })
    );
    const before = animated();
    press("ArrowRight");
    await settle();
    expect(flipOverlay()).toBeNull();
    expect(animated() - before, "a fade replaces the flip").toBe(1);
    expect(calls()[calls().length - 1]?.[0]).toStrictEqual([
      { opacity: 0 },
      { opacity: 1 },
    ]);
    expect(view.style.opacity).toBe("");
    expect(drawn()).toStrictEqual(["/image/404/image", "/image/405/image"]);
  });

  it("settles a flip at once when its WebGL context is lost", async () => {
    let lost = false;
    stubCanvasContexts(() => lost);

    const world = await openUnanimated({
      galleryId: "95",
      ids: FLIP_IDS,
      at: 2,
      mode: "double",
      profile: { animation: "flip" },
    });
    const view = world.container as HTMLElement;
    layoutRestores.push(layOutFlip(view, [LEFT_BOX, RIGHT_BOX]));
    press("ArrowRight");
    const mesh = flipOverlay()?.querySelector(
      ".manga-reader-flip-mesh"
    ) as HTMLCanvasElement | null;
    expect(mesh, "the flip is running on its mesh renderer").toBeTruthy();

    lost = true;
    mesh!.dispatchEvent(new Event("webglcontextlost"));

    expect(flipOverlay(), "the failed flip is removed at once").toBeNull();
    expect(
      drawn(),
      "and the screen it was turning to is on show"
    ).toStrictEqual(["/image/404/image", "/image/405/image"]);
  });

  it("reuses its offscreen canvases across flips and releases them on close", async () => {
    const canvases = stubCanvasContexts();

    const world = await openUnanimated({
      galleryId: "96",
      ids: FLIP_IDS,
      at: 2,
      mode: "double",
      profile: {
        animation: "flip",
        duration: { fade: 10, slide: 10, flip: 10 },
      },
    });
    const view = world.container as HTMLElement;
    layoutRestores.push(layOutFlip(view, [LEFT_BOX, RIGHT_BOX]));

    press("ArrowRight");
    await settle(80);
    press("ArrowRight");
    await settle(80);

    expect(
      canvases.size,
      "two turns reuse the front, back and shadow canvases"
    ).toBe(3);

    deactivate();
    expect(
      [...canvases].map((canvas) => canvas.width),
      "closing the reader frees the cached canvases"
    ).toStrictEqual([0, 0, 0]);
  });

  it("does not animate the first screen when opening with flip", async () => {
    await openUnanimated({
      galleryId: "87",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { animation: "flip" },
    });
    expect(flipOverlay()).toBeNull();
  });

  it("respects reduced motion for the flip", async () => {
    (window as { matchMedia?: unknown }).matchMedia = (query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    });
    const world = await openUnanimated({
      galleryId: "93",
      ids: FLIP_IDS,
      at: 2,
      mode: "double",
      profile: { animation: "flip" },
    });
    const view = world.container as HTMLElement;
    layoutRestores.push(layOutFlip(view, [LEFT_BOX, RIGHT_BOX]));
    const before = animated();
    press("ArrowRight");
    expect(flipOverlay()).toBeNull();
    expect(animated()).toBe(before);
    expect(drawn()).toStrictEqual(["/image/404/image", "/image/405/image"]);
  });

  it("turns the wheel immediately during an arrival animation", async () => {
    const pending = new Promise<void>(() => {});
    const animate = vi.spyOn(Element.prototype, "animate").mockImplementation(
      () =>
        ({
          cancel() {},
          finished: pending,
        }) as unknown as Animation
    );
    const world = await openUnanimated({
      galleryId: "91",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { animation: "slide" },
    });

    const view = world.container as HTMLElement;
    const images = () =>
      [...(view.querySelectorAll(".manga-reader-screen img") ?? [])].map(
        (img) => img.getAttribute("src")
      );
    const wheel = () =>
      view.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY: 120,
          bubbles: true,
          cancelable: true,
        })
      );
    wheel();
    await settle();
    const [first] = animate.mock.instances as unknown as Element[];
    expect(
      first?.classList.contains("manga-reader-screen"),
      "the wheel's container stays still"
    ).toBe(true);
    expect(
      images(),
      "the wheel turns instead of waiting for the slide"
    ).toStrictEqual(["/image/402/image"]);

    wheel();
    await settle();
    expect(
      images(),
      "and the next notch replaces the running turn at once"
    ).toStrictEqual(["/image/403/image"]);
  });
});
