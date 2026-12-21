// @vitest-environment jsdom
/**
 * Screen arrival animations: fade and slide, and the reduced-motion skip.
 * their system for less motion does not get it.
 *
 * Ported from `tests/reader/06-fade.js`. Decoration only: what is pinned is that
 * the animation is asked for when it is wanted, and not when it is not.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { press, settle, startReader } from "../support/reader";
import {
  ANIMATION_MS,
  parseReaderSettings,
} from "../../src/core/settings/reader";
import { settings } from "../../src/core/settings";

const IDS = ["401", "402", "403", "404", "405"];

const calls = () =>
  (Element.prototype.animate as unknown as { mock?: { calls: unknown[][] } })
    .mock?.calls ?? [];

const animated = () => calls().length;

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
  vi.restoreAllMocks();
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
  it("is asked for once per screen, for the keyframes it says", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "single" });

    expect(animated(), "the screen was animated in, once").toBe(1);
    const [keyframes, options] = calls()[0] as [
      { opacity: number }[],
      { duration?: number },
    ];
    expect(keyframes).toStrictEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(options.duration).toBe(ANIMATION_MS);
  });

  it("is skipped when the reader has turned it off", async () => {
    await startReader({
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

    await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { animation: "fade" },
    });
    expect(animated(), "decoration does not overrule the system").toBe(0);
  });

  it("slides a forward screen in from the reading side", async () => {
    await startReader({
      galleryId: "8",
      ids: IDS,
      at: 2,
      mode: "single",
      profile: { animation: "slide" },
    });
    const [keyframes] = calls()[0] as [{ transform?: string }[]];
    expect(keyframes[0]?.transform).toContain("translateX(100%)");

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
    await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { animation: "slide", direction: "rtl" },
    });
    const [keyframes] = calls()[0] as [{ transform?: string }[]];
    expect(keyframes[0]?.transform).toContain("translateX(-100%)");
  });

  it("waits for a slide before the next wheel turn", async () => {
    let finish = () => {};
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const animate = vi.spyOn(Element.prototype, "animate").mockImplementation(
      () =>
        ({
          cancel() {},
          finished: pending,
        }) as unknown as Animation
    );
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { animation: "slide" },
    });
    expect(
      (
        animate.mock.instances[0] as unknown as Element | undefined
      )?.classList.contains("manga-reader-screen"),
      "the wheel's container stays still"
    ).toBe(true);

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
    wheel();
    await settle();
    expect(
      images(),
      "the wheel waits for the arrival animation to finish"
    ).toStrictEqual(["/image/401/image"]);

    finish();
    await settle();
    expect(
      images(),
      "then the queued turns run one animation at a time"
    ).toStrictEqual(["/image/403/image"]);
  });
});
