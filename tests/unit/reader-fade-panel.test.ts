// @vitest-environment jsdom
/**
 * The fade's own control in the options panel.
 *
 * Ported from the second block of `tests/reader/06-fade.js`: a pair of buttons —
 * one of which means nothing — and a length that is the plugin's rather than the
 * reader's, which is why there is no slider for it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { mutations } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { FADE_MS, readSettings } from "../../src/features/lightbox/settings";
import { settle, startReader, turn } from "../support/reader";
import { settings } from "../../src/core/settings";

const IDS = ["401", "402", "403", "404", "405"];

const calls = () =>
  (Element.prototype.animate as unknown as { mock?: { calls: unknown[][] } })
    .mock?.calls ?? [];

beforeEach(() => {
  resetClient();
  mutations.length = 0;
  settings.settingsLoaded = true;
  vi.spyOn(Element.prototype, "animate").mockImplementation(
    () => ({ cancel() {}, finished: Promise.resolve() }) as unknown as Animation
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the fade's control", () => {
  it("is two buttons, and the second half draws nothing", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
    });

    const panel = world.box.lightbox.querySelector(
      ".manga-reader-menu-settings"
    ) as HTMLElement;
    const off = panel.querySelector("#manga-reader-fade-off") as HTMLElement;
    const on = panel.querySelector("#manga-reader-fade-on") as HTMLElement;

    expect(off && on, "the panel offers the fade as two buttons").toBeTruthy();
    expect(
      [off.textContent, on.textContent],
      "named for what they do"
    ).toStrictEqual(["None", "Fade in"]);
    expect(on.classList.contains("is-on"), "fading is the default").toBe(true);
    expect(off.classList.contains("is-on")).toBe(false);

    // A turn fades, for the length the plugin chose — not one the reader picks.
    const before = calls().length;
    turn(world.box);
    await settle();
    const turned = calls().slice(before);
    expect(turned.length, "a turn fades as it arrives").toBeGreaterThan(0);
    expect(
      (turned[turned.length - 1]?.[1] as { duration?: number } | undefined)
        ?.duration,
      "for a length that is the plugin's"
    ).toBe(FADE_MS);

    // The other half means what it says: the screen arrives at once.
    off.click();
    await settle();
    expect(
      off.classList.contains("is-on") && !on.classList.contains("is-on"),
      "choosing no fading moves the mark to that half"
    ).toBe(true);

    const held = calls().length;
    turn(world.box);
    await settle();
    expect(
      calls().length,
      "and a screen after it is drawn with no animation"
    ).toBe(held);

    // Put back: the setting is the library's, and the write carries the map.
    on.click();
    await settle();
    expect(readSettings().fade).toBe(true);

    const write = [...mutations]
      .reverse()
      .find((mutation) => mutation.text.includes("configurePlugin"));
    const saved = JSON.parse(
      (write?.variables as { input?: { readerSettings?: string } })?.input
        ?.readerSettings || "{}"
    );
    expect(
      saved.profiles?.double?.fade,
      "the choice is written with the library, not only changed in memory"
    ).toBe(true);
  });
});
