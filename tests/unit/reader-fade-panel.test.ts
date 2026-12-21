// @vitest-environment jsdom
/**
 * The animation control in the options panel.
 *
 * Ported from the second block of `tests/reader/06-fade.js`: buttons for the
 * arrival animation, each with its own duration slider stored with the library.
 */
import { fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { mutations } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { DEFAULT_DURATION, readSettings } from "../../src/core/settings/reader";
import { settle, startReader, turn } from "../support/reader";
import { settings } from "../../src/core/settings";

const IDS = ["401", "402", "403", "404", "405"];

const calls = () =>
  (Element.prototype.animate as unknown as { mock?: { calls: unknown[][] } })
    .mock?.calls ?? [];

const savedReaderSettings = () => {
  const write = [...mutations]
    .reverse()
    .find((mutation) => mutation.text.includes("configurePlugin"));
  return JSON.parse(
    (write?.variables as { input?: { readerSettings?: string } })?.input
      ?.readerSettings || "{}"
  );
};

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

describe("the animation control", () => {
  it("offers none, fade, slide and flip, and none draws nothing", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
    });

    const panel = world.box.lightbox.querySelector(
      ".manga-reader-menu-settings"
    ) as HTMLElement;
    const off = panel.querySelector(
      "#manga-reader-animation-off"
    ) as HTMLElement;
    const fade = panel.querySelector(
      "#manga-reader-animation-fade"
    ) as HTMLElement;
    const slide = panel.querySelector(
      "#manga-reader-animation-slide"
    ) as HTMLElement;
    const flip = panel.querySelector(
      "#manga-reader-animation-flip"
    ) as HTMLElement;

    expect(
      off && fade && slide && flip,
      "the panel offers four animations"
    ).toBeTruthy();
    expect(
      [off.textContent, fade.textContent, slide.textContent, flip.textContent],
      "named for what they do"
    ).toStrictEqual(["None", "Fade in", "Slide", "Flip"]);
    expect(fade.classList.contains("is-on"), "fading is the default").toBe(
      true
    );
    expect(off.classList.contains("is-on")).toBe(false);
    expect(slide.classList.contains("is-on")).toBe(false);
    expect(flip.classList.contains("is-on")).toBe(false);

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
    ).toBe(DEFAULT_DURATION.fade);

    // None means what it says: the screen arrives at once.
    off.click();
    await settle();
    expect(
      off.classList.contains("is-on") && !fade.classList.contains("is-on"),
      "choosing none moves the mark there"
    ).toBe(true);

    const held = calls().length;
    turn(world.box);
    await settle();
    expect(
      calls().length,
      "and a screen after it is drawn with no animation"
    ).toBe(held);

    // Slide is drawn too, and the choice is the library's.
    slide.click();
    await settle();
    expect(readSettings().animation).toBe("slide");
    const beforeSlide = calls().length;
    world.box.navLeft.click();
    await settle();
    const slid = calls().slice(beforeSlide);
    expect(slid.length, "both the old and new screens slide").toBe(2);
    const enter = slid[0]?.[0] as { transform?: string }[] | undefined;
    const exit = slid[1]?.[0] as { transform?: string }[] | undefined;
    expect(enter?.[0]?.transform, "the screen enters from the left").toContain(
      "translateX(-100%)"
    );
    expect(
      exit?.[1]?.transform,
      "and the old one leaves to the right"
    ).toContain("translateX(100%)");

    expect(
      savedReaderSettings().profiles?.double?.animation,
      "the choice is written with the library, not only changed in memory"
    ).toBe("slide");
  });

  it("adjusts each animation's duration separately and saves it", async () => {
    const world = await startReader({
      galleryId: "88",
      ids: IDS,
      at: 1,
      mode: "double",
    });
    const panel = world.box.lightbox.querySelector(
      ".manga-reader-menu-settings"
    ) as HTMLElement;
    const slider = (id: string) =>
      panel.querySelector("#" + id) as HTMLInputElement | null;
    const durationIds = () =>
      [
        ...panel.querySelectorAll<HTMLInputElement>('input[id$="-duration"]'),
      ].map((input) => input.id);
    const choose = async (id: string) => {
      (panel.querySelector("#" + id) as HTMLElement).click();
      await settle();
    };
    const fade = slider("manga-reader-fade-duration");
    expect(Number(fade?.value)).toBe(DEFAULT_DURATION.fade);
    expect(durationIds()).toStrictEqual(["manga-reader-fade-duration"]);
    expect(
      panel.querySelector('label[for="manga-reader-fade-duration"]')
        ?.textContent
    ).toBe("Fade in duration");

    fireEvent.change(fade as HTMLInputElement, {
      target: { value: "350" },
    });
    await settle();

    await choose("manga-reader-animation-slide");
    const slide = slider("manga-reader-slide-duration") as HTMLInputElement;
    expect(Number(slide?.value)).toBe(DEFAULT_DURATION.slide);
    expect(durationIds()).toStrictEqual(["manga-reader-slide-duration"]);
    fireEvent.change(slide, { target: { value: "450" } });
    await settle();

    await choose("manga-reader-animation-flip");
    const flip = slider("manga-reader-flip-duration") as HTMLInputElement;
    expect(Number(flip?.value)).toBe(DEFAULT_DURATION.flip);
    expect(durationIds()).toStrictEqual(["manga-reader-flip-duration"]);
    fireEvent.change(flip, { target: { value: "1500" } });
    await settle();

    await choose("manga-reader-animation-off");
    expect(durationIds()).toStrictEqual([]);

    const expected = { fade: 350, slide: 450, flip: 1500 };
    expect(readSettings().duration).toStrictEqual(expected);
    expect(savedReaderSettings().profiles?.double?.duration).toStrictEqual(
      expected
    );
  });
});
