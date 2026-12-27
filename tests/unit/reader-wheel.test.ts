// @vitest-environment jsdom
/**
 * The wheel, on the pages.
 *
 * Ported from the first block of `tests/reader/11-wheel.js`. One notch is one
 * screen — the gesture a hand on a wheel in front of a book makes — and a
 * trackpad's burst of small events is added up rather than turned one screen per
 * event.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { drawn, settle, startReader } from "../support/reader";

const IDS = ["401", "402", "403", "404", "405"];

const wheel = (container: Element, deltaY: number, init: WheelEventInit = {}) =>
  container.dispatchEvent(
    new WheelEvent("wheel", {
      deltaY,
      bubbles: true,
      cancelable: true,
      ...init,
    })
  );

/** Gives the container a laid-out box, which jsdom does not measure. */
function size(container: HTMLElement): void {
  Object.defineProperty(container, "clientWidth", {
    value: 1000,
    configurable: true,
  });
  Object.defineProperty(container, "clientHeight", {
    value: 1000,
    configurable: true,
  });
}

beforeEach(() => {
  resetClient();
});

describe("the wheel", () => {
  it("turns one screen for a line-mode wheel notch", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    wheel(world.container as HTMLElement, 3, { deltaMode: 1 });
    await settle();
    expect(drawn()).toStrictEqual(["/image/402/image"]);
  });

  it("turns one screen for a page-mode wheel notch", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    wheel(world.container as HTMLElement, 1, { deltaMode: 2 });
    await settle();
    expect(drawn()).toStrictEqual(["/image/402/image"]);
  });

  it("leaves the view alone for a zero-length wheel event", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const view = world.container as HTMLElement;
    const before = view.style.transform;
    wheel(view, 0, { shiftKey: true });
    await settle();
    expect(view.style.transform).toBe(before);
  });

  it("pans the pages in the direction of the wheel", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const view = world.container as HTMLElement;
    size(view);
    wheel(view, -120, { shiftKey: true });
    await settle();
    expect(view.style.transform).toContain("translate(0px, 75px)");
  });

  it("pans a trackpad's small shifted deltas in proportion", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const view = world.container as HTMLElement;
    size(view);
    wheel(view, -4, { shiftKey: true });
    await settle();
    expect(view.style.transform).toContain("translate(0px, 2px)");
  });

  it("handles a wheel event on the untransformed picture area", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const view = world.container as HTMLElement;
    const display = view.parentElement as HTMLElement;
    size(view);

    wheel(display, -120, { ctrlKey: true });
    await settle();
    expect(view.style.transform).toContain("scale(1.1)");
  });

  it("stops panning when the pages have just left the picture area", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const view = world.container as HTMLElement;
    size(view);
    const panY = () => {
      const match = /translate\([^,]+,\s*([-\d.e]+)px\)/.exec(
        view.style.transform
      );
      return match ? Number(match[1]) : NaN;
    };

    for (let i = 0; i < 20; i++) wheel(view, -120, { shiftKey: true });
    await settle();
    expect(panY()).toBeCloseTo(1001, 3);

    for (let i = 0; i < 40; i++) wheel(view, 120, { shiftKey: true });
    await settle();
    expect(panY()).toBeCloseTo(-1001, 3);

    wheel(view, -120, { ctrlKey: true });
    for (let i = 0; i < 30; i++) wheel(view, -120, { shiftKey: true });
    await settle();
    expect(panY()).toBeCloseTo(1051, 3);
  });

  it("keeps plain wheel events on overlays inside the display untouched", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const view = world.container as HTMLElement;
    const control = document.createElement("button");
    (view.parentElement as HTMLElement).appendChild(control);
    try {
      const before = view.style.transform;
      expect(wheel(control, -120), "the control keeps its own wheel").toBe(
        true
      );
      await settle();
      expect(view.style.transform).toBe(before);
      expect(drawn()).toStrictEqual(["/image/401/image"]);
    } finally {
      control.remove();
    }
  });

  it("pans with shift + wheel over the footer", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const view = world.container as HTMLElement;
    size(view);
    const footer = world.box.lightbox.querySelector(
      ".Lightbox-footer"
    ) as HTMLElement;

    expect(
      wheel(footer, -120, { shiftKey: true }),
      "shift + wheel pans instead of doing nothing"
    ).toBe(false);
    await settle();
    expect(view.style.transform).toContain("translate(0px, 75px)");
  });

  it("zooms with ctrl + wheel over a page arrow", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const view = world.container as HTMLElement;
    size(view);

    expect(
      wheel(world.box.navRight, -120, { ctrlKey: true }),
      "ctrl + wheel zooms over a page arrow instead of browser zoom"
    ).toBe(false);
    await settle();
    expect(view.style.transform).toContain("scale(1.1)");
  });

  it("zooms with ctrl + wheel over the progress bar", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const view = world.container as HTMLElement;
    size(view);
    const bar = world.box.lightbox.querySelector(
      ".manga-reader-progress"
    ) as HTMLElement;

    expect(
      wheel(bar, -120, { ctrlKey: true }),
      "ctrl + wheel zooms over the column bar instead of browser zoom"
    ).toBe(false);
    await settle();
    expect(view.style.transform).toContain("scale(1.1)");
  });

  it("scrolls the column for a modifier chord bound to scroll", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "scroll",
      profile: { wheel: { plain: "scroll", shift: "scroll", ctrl: "zoom" } },
    });
    const view = world.container as HTMLElement;
    Object.defineProperty(view, "scrollHeight", {
      configurable: true,
      value: 2000,
    });
    Object.defineProperty(view, "clientHeight", {
      configurable: true,
      value: 1000,
    });
    view.scrollTop = 0;

    expect(wheel(view, 120, { shiftKey: true })).toBe(false);
    await settle();
    expect(view.scrollTop).toBe(120);
  });

  it("zooms a trackpad pinch in proportion rather than one step per event", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const view = world.container as HTMLElement;
    const scale = () => {
      const match = /scale\(([\d.]+)\)/.exec(view.style.transform || "");
      return match ? Number(match[1]) : 1;
    };

    wheel(view, -4, { ctrlKey: true });
    await settle();
    const one = scale();
    expect(one, "a small pinch starts zooming at once").toBeGreaterThan(1);
    expect(one).toBeLessThan(1.02);

    for (let i = 0; i < 19; i++) wheel(view, -4, { ctrlKey: true });
    await settle();
    expect(
      scale(),
      "twenty small events do not run away to the maximum zoom"
    ).toBeLessThan(1.5);
  });

  it("turns a screen for one notch, and adds up a trackpad's small ones", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
    });
    const view = world.container as HTMLElement;

    const opened = drawn();
    expect(opened).toStrictEqual(["/image/401/image"]);

    wheel(view, 120);
    await settle();
    expect(drawn(), "one notch turns a screen").toStrictEqual([
      "/image/402/image",
      "/image/403/image",
    ]);

    // A trackpad sends a burst of small events for one flick: part of a notch does
    // nothing, and the rest is kept.
    const turned = drawn();
    wheel(view, -40);
    wheel(view, -40);
    await settle();
    expect(drawn(), "two thirds of a notch is not a screen").toStrictEqual(
      turned
    );

    wheel(view, -40);
    await settle();
    expect(drawn(), "and the rest of it is the screen back").toStrictEqual(
      opened
    );
  });
});
