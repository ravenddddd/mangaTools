// @vitest-environment jsdom
/**
 * The fade: a screen arrives rather than snapping in — and a reader who has asked
 * their system for less motion does not get it.
 *
 * Ported from `tests/reader/06-fade.js`. Decoration only: what is pinned is that
 * the animation is asked for when it is wanted, and not when it is not.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { startReader } from "../support/reader";
import { FADE_MS } from "../../src/features/lightbox/settings";
import { settings } from "../../src/core/settings";

const IDS = ["401", "402", "403", "404", "405"];

const calls = () =>
  (Element.prototype.animate as unknown as { mock?: { calls: unknown[][] } })
    .mock?.calls ?? [];

const animated = () => calls().length;

beforeEach(() => {
  resetClient();
  // The settings object lives on the namespace: a case that turns the fade off
  // leaves it off for the next one unless it is put back here.
  settings.readerSettingsRaw = null;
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

describe("the fade", () => {
  it("is asked for once per screen, for the keyframes it says", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "single" });

    expect(animated(), "the screen was faded in, once").toBe(1);
    const [keyframes, options] = calls()[0] as [
      { opacity: number }[],
      { duration?: number },
    ];
    expect(keyframes).toStrictEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(options.duration).toBe(FADE_MS);
  });

  it("is skipped when the reader has turned it off", async () => {
    await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
      profile: { fade: false },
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
      profile: { fade: true },
    });
    expect(animated(), "decoration does not overrule the system").toBe(0);
  });
});
