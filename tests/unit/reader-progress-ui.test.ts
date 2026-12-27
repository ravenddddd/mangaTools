// @vitest-environment jsdom
/**
 * The progress bar's own switches.
 *
 * Ported from `tests/reader/13-progress.js`. What is asserted is not that the
 * setting is written but that the *drawing* stops: a switch that writes a setting
 * nobody reads is a switch that does nothing.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import "./fakes/plugin-api";
import "./fakes/intl";
import { mutations } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { readSettings } from "../../src/core/settings/reader";
import { layOutPageBoxes, settle, startReader } from "../support/reader";
import { settings } from "../../src/core/settings";

const IDS = ["401", "402", "403", "404", "405", "406", "407", "408"];
const CHAPTERS = JSON.stringify({
  v: 1,
  chapters: [
    { title: "開幕", files: ["402", "403"], images: ["402", "403"] },
    { title: "中盤", files: ["405", "406"], images: ["405", "406"] },
  ],
});

beforeEach(() => {
  resetClient();
  mutations.length = 0;
  // The reader's settings are saved through the plugin's whole map, and a save
  // before Stash has answered is refused — so the page may assume it has.
  settings.settingsLoaded = true;
});

/** The reader settings the last settings write carried */
const savedReaderSettings = () => {
  const write = [...mutations]
    .reverse()
    .find((mutation) => mutation.text.includes("configurePlugin"));
  const raw = (write?.variables as { input?: { readerSettings?: string } })
    ?.input?.readerSettings;
  return raw ? JSON.parse(raw) : null;
};

describe("the progress bar's switches", () => {
  it("take the marks, then the bar, and write what they say", async () => {
    const world = await startReader({
      galleryId: "31",
      ids: IDS,
      at: 1,
      mode: "double",
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    await settle();

    const panel = world.box.lightbox.querySelector(
      ".manga-reader-menu-settings"
    ) as HTMLElement;
    const control = (id: string) => panel.querySelector(id) as HTMLInputElement;
    const flip = (id: string) => {
      control(id).click();
    };
    const bar = () =>
      world.box.lightbox.querySelector(".manga-reader-progress");
    const ticks = () =>
      bar()?.querySelectorAll(".manga-reader-progress-node").length ?? 0;

    // Both on, which is what the plugin did before either switch existed.
    expect(control("#manga-reader-show-progress").checked).toBe(true);
    expect(control("#manga-reader-show-marks").checked).toBe(true);
    expect(bar(), "a bar on the page").toBeTruthy();
    expect(
      ticks(),
      "with a mark per chapter that begins inside the book"
    ).toBeGreaterThan(0);

    // Marks off: the ticks go, and only the ticks do.
    flip("#manga-reader-show-marks");
    await settle();
    expect(ticks(), "the ticks are gone").toBe(0);
    expect(bar(), "the bar they were marks on is still there").toBeTruthy();
    expect(
      readSettings().showChapterMarks,
      "and the setting is with the library, like every other one"
    ).toBe(false);
    expect(
      savedReaderSettings()?.profiles?.double?.showChapterMarks,
      "…written into the map Stash is sent, not only into memory"
    ).toBe(false);

    flip("#manga-reader-show-marks");
    await settle();
    expect(ticks(), "they come back").toBeGreaterThan(0);

    // The bar itself off: taken off the page rather than hidden — an element still
    // in the lightbox is an element still taking pointers.
    flip("#manga-reader-show-progress");
    await settle();
    expect(bar()).toBeNull();
    expect(readSettings().showProgress).toBe(false);
  });

  it("reschedules the idle clock when the setting changes", async () => {
    const world = await startReader({
      galleryId: "31",
      ids: IDS,
      at: 1,
      mode: "scroll",
      profile: { progressIdleMs: -1 },
    });
    await settle();

    const bar = world.box.lightbox.querySelector(
      ".manga-reader-progress"
    ) as HTMLElement;
    expect(
      bar.classList.contains("is-idle"),
      "a never-hide bar is out at once"
    ).toBe(false);
    const slider = world.box.lightbox.querySelector(
      "#manga-reader-idle"
    ) as HTMLInputElement;

    vi.useFakeTimers();
    try {
      fireEvent.change(slider, { target: { value: "1" } });
      await vi.advanceTimersByTimeAsync(650);
    } finally {
      vi.useRealTimers();
    }

    expect(
      bar.classList.contains("is-idle"),
      "the new finite clock puts the bar away"
    ).toBe(true);
  });

  it("keeps the bar's length when switching from double pages to single", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 2,
      mode: "double",
      profile: { progressIdleMs: -1 },
    });
    await settle();

    const measurePages = () => layOutPageBoxes(world.container, 400, 2).length;
    const track = () =>
      world.box.lightbox.querySelector(
        ".manga-reader-progress-track"
      ) as HTMLElement;

    expect(measurePages()).toBe(2);
    window.dispatchEvent(new Event("resize"));
    await settle();
    expect(track().style.width).toBe("802px");

    (
      world.box.lightbox.querySelector(
        "#manga-reader-single-page"
      ) as HTMLElement
    ).click();
    await settle();
    expect(measurePages()).toBe(1);
    expect(track().style.width).toBe("400px");
  });

  it("keeps the page box width when a page image fails", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 2,
      profile: { progressIdleMs: -1 },
    });
    await settle();

    const page = layOutPageBoxes(world.container, 400)[0];
    const image = page.querySelector("img") as HTMLImageElement;
    Object.defineProperty(image, "offsetWidth", {
      configurable: true,
      value: 20,
    });

    fireEvent.error(image);
    window.dispatchEvent(new Event("resize"));
    await settle();

    const track = world.box.lightbox.querySelector(
      ".manga-reader-progress-track"
    ) as HTMLElement;
    expect(track.style.width).toBe("400px");
  });

  it("restarts a running idle clock when the duration changes", async () => {
    const world = await startReader({
      galleryId: "31",
      ids: IDS,
      at: 1,
      mode: "scroll",
      profile: { progressIdleMs: -1 },
    });
    await settle();

    const bar = world.box.lightbox.querySelector(
      ".manga-reader-progress"
    ) as HTMLElement;
    const slider = world.box.lightbox.querySelector(
      "#manga-reader-idle"
    ) as HTMLInputElement;

    vi.useFakeTimers();
    try {
      fireEvent.change(slider, { target: { value: "2" } });
      await vi.advanceTimersByTimeAsync(700);
      fireEvent.change(slider, { target: { value: "1" } });
      await vi.advanceTimersByTimeAsync(350);
      expect(
        bar.classList.contains("is-idle"),
        "the old one-second clock did not put it away"
      ).toBe(false);
      await vi.advanceTimersByTimeAsync(200);
    } finally {
      vi.useRealTimers();
    }

    expect(bar.classList.contains("is-idle")).toBe(true);
  });
});
