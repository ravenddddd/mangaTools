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

const IDS = ["401", "402", "403", "404", "405"];

const animated = () =>
  (Element.prototype.animate as unknown as { mock?: { calls: unknown[] } }).mock
    ?.calls.length ?? 0;

beforeEach(() => {
  resetClient();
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
  it("is asked for when the screen arrives", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1 });
    expect(animated(), "the screen was faded in").toBeGreaterThan(0);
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

    await startReader({ galleryId: "8", ids: IDS, at: 1 });
    expect(animated(), "decoration does not overrule the system").toBe(0);
  });
});
