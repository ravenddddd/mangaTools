// @vitest-environment jsdom
/**
 * The header and footer visibility modes: hover reveal, touch reveal, tapping
 * outside to put a bar away, and the idle timer on touch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import {
  drawn,
  layOut,
  layOutPage,
  pointer,
  settle,
  startReader,
} from "../support/reader";
import {
  CHROME_HOVER_HIDE_MS,
  CHROME_TOUCH_IDLE_MS,
  CLASS_ARROWS_HIDDEN,
  CLASS_FOOTER_HIDDEN,
  CLASS_FOOTER_OFF,
  CLASS_FOOTER_OVERLAY,
  CLASS_HEADER_OFF,
  CLASS_HEADER_RESERVE,
} from "../../src/features/lightbox/chrome/reveal";
import { settings } from "../../src/core/settings";

const IDS = ["401", "402", "403", "404", "405"];

type World = Awaited<ReturnType<typeof startReader>>;

const lightboxOf = (world: World) => world.box.lightbox;
const displayOf = (world: World) =>
  world.container?.parentElement as HTMLElement;
const headerOf = (world: World) =>
  lightboxOf(world).querySelector(".manga-reader-chrome") as HTMLElement;
const footerOf = (world: World) =>
  lightboxOf(world).querySelector(".Lightbox-footer") as HTMLElement;
const progressOf = (world: World) =>
  lightboxOf(world).querySelector(".manga-reader-progress") as HTMLElement;

function has(world: World, name: string): boolean {
  return lightboxOf(world).classList.contains(name);
}

function stubBars(world: World): {
  header: HTMLElement;
  footer: HTMLElement;
  progress: HTMLElement;
} {
  const header = headerOf(world);
  const footer = footerOf(world);
  const progress = progressOf(world);
  layOut(header, { left: 0, top: 0, width: 1000, height: 56 });
  layOut(footer, { left: 0, top: 628, width: 1000, height: 72 });
  layOut(progress, { left: 0, top: 682, width: 1000, height: 18 });
  return { header, footer, progress };
}

function movePointer(world: World, x: number, y: number): void {
  displayOf(world).dispatchEvent(
    pointer("pointermove", { x, y, touch: false })
  );
}

function tap(world: World, x: number, y: number): void {
  displayOf(world).dispatchEvent(pointer("pointerdown", { id: 1, x, y }));
  document.dispatchEvent(pointer("pointerup", { id: 1, x, y }));
}

function choose(world: World, id: string, value: string): void {
  const select = lightboxOf(world).querySelector("#" + id) as HTMLSelectElement;
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  resetClient();
});

describe("the mode classes", () => {
  it("starts with both bars always shown", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    expect(has(world, CLASS_HEADER_RESERVE)).toBe(false);
    expect(has(world, CLASS_FOOTER_OVERLAY)).toBe(false);
    expect(has(world, CLASS_HEADER_OFF)).toBe(false);
    expect(has(world, CLASS_FOOTER_OFF)).toBe(false);
  });

  it("puts the chosen modes on the lightbox and saves them per reading mode", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    stubBars(world);

    choose(world, "manga-reader-header-mode", "reserve");
    await settle();
    expect(has(world, CLASS_HEADER_RESERVE)).toBe(true);
    expect(
      has(world, CLASS_HEADER_OFF),
      "the bar stays up until the pointer leaves it"
    ).toBe(false);

    choose(world, "manga-reader-footer-mode", "overlay");
    await settle();
    expect(has(world, CLASS_FOOTER_OVERLAY)).toBe(true);

    vi.useFakeTimers();
    movePointer(world, 500, 300);
    vi.advanceTimersByTime(CHROME_HOVER_HIDE_MS);
    expect(has(world, CLASS_HEADER_OFF)).toBe(true);
    expect(has(world, CLASS_FOOTER_OFF)).toBe(true);

    expect(settings.readerSettings.profiles.single.headerMode).toBe("reserve");
    expect(settings.readerSettings.profiles.single.footerMode).toBe("overlay");
    expect(
      settings.readerSettings.profiles.double.headerMode,
      "another reading mode keeps its own choice"
    ).toBe("always");
  });

  it("hides the footer completely while leaving the progress setting alone", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      profile: { progressIdleMs: -1, footerMode: "hidden" },
    });
    await settle();
    expect(has(world, CLASS_FOOTER_HIDDEN)).toBe(true);
    expect(
      lightboxOf(world).querySelector(".manga-reader-progress"),
      "the progress bar is not tied to the footer's visibility"
    ).toBeTruthy();
  });

  it("hides the page arrows when the switch is off", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    const lightbox = lightboxOf(world);
    const arrows = lightbox.querySelector(
      "#manga-reader-show-arrows"
    ) as HTMLInputElement;
    expect(has(world, CLASS_ARROWS_HIDDEN)).toBe(false);
    expect(arrows.checked).toBe(true);

    arrows.click();
    await settle();
    expect(has(world, CLASS_ARROWS_HIDDEN)).toBe(true);
    expect(settings.readerSettings.profiles.single.showArrows).toBe(false);
    expect(
      settings.readerSettings.profiles.double.showArrows,
      "another mode keeps its own choice"
    ).toBe(true);
  });
});

describe("hovering a hidden bar", () => {
  it("reveals the header and the footer on their own and puts each away", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      profile: { headerMode: "overlay", footerMode: "overlay" },
    });
    await settle();
    stubBars(world);
    vi.useFakeTimers();

    movePointer(world, 100, 40);
    expect(
      has(world, CLASS_HEADER_OFF),
      "the overlay trigger is the edge band, not the whole top"
    ).toBe(true);
    movePointer(world, 100, 600);
    expect(
      has(world, CLASS_FOOTER_OFF),
      "the page above the footer does not reveal it"
    ).toBe(true);

    movePointer(world, 100, 20);
    expect(
      has(world, CLASS_HEADER_OFF),
      "the top band reveals the header"
    ).toBe(false);
    expect(has(world, CLASS_FOOTER_OFF), "the footer stays hidden").toBe(true);

    movePointer(world, 100, 660);
    expect(
      has(world, CLASS_FOOTER_OFF),
      "the footer's own area reveals it"
    ).toBe(false);
    expect(has(world, CLASS_HEADER_OFF), "and the header waits to leave").toBe(
      false
    );

    vi.advanceTimersByTime(CHROME_HOVER_HIDE_MS);
    expect(has(world, CLASS_HEADER_OFF), "the header goes once left").toBe(
      true
    );
    expect(
      has(world, CLASS_FOOTER_OFF),
      "the footer stays while pointed at"
    ).toBe(false);

    movePointer(world, 100, 20);
    vi.advanceTimersByTime(CHROME_HOVER_HIDE_MS);
    expect(has(world, CLASS_HEADER_OFF)).toBe(false);
    expect(has(world, CLASS_FOOTER_OFF)).toBe(true);
  });

  it("keeps the footer down while the pointer is on the progress bar", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      profile: { footerMode: "overlay" },
    });
    await settle();
    const { footer, progress } = stubBars(world);
    vi.useFakeTimers();

    movePointer(world, 100, 690);
    expect(
      has(world, CLASS_FOOTER_OFF),
      "the progress row is not a footer trigger"
    ).toBe(true);

    movePointer(world, 100, 660);
    expect(has(world, CLASS_FOOTER_OFF), "the footer shows above it").toBe(
      false
    );

    footer.dispatchEvent(
      pointer("pointermove", { x: 100, y: 690, touch: false })
    );
    expect(
      has(world, CLASS_FOOTER_OFF),
      "moving onto the bar puts the footer away at once"
    ).toBe(true);

    progress.dispatchEvent(
      pointer("pointermove", { x: 100, y: 690, touch: false })
    );
    vi.advanceTimersByTime(CHROME_HOVER_HIDE_MS);
    expect(has(world, CLASS_FOOTER_OFF), "and it stays away over the bar").toBe(
      true
    );

    movePointer(world, 100, 660);
    expect(has(world, CLASS_FOOTER_OFF), "it can come back above the bar").toBe(
      false
    );
  });

  it("keeps both bars away from the progress bar in the column", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "scroll",
      profile: { headerMode: "overlay", footerMode: "overlay" },
    });
    await settle();
    const { progress } = stubBars(world);
    layOut(progress, { left: 900, top: 18, width: 16, height: 672 });
    vi.useFakeTimers();

    movePointer(world, 908, 25);
    expect(
      has(world, CLASS_HEADER_OFF),
      "the bar's top does not summon the header"
    ).toBe(true);
    movePointer(world, 908, 660);
    expect(
      has(world, CLASS_FOOTER_OFF),
      "nor does its bottom summon the footer"
    ).toBe(true);

    movePointer(world, 100, 25);
    expect(has(world, CLASS_HEADER_OFF)).toBe(false);
    movePointer(world, 908, 25);
    expect(
      has(world, CLASS_HEADER_OFF),
      "entering the bar puts a shown header away"
    ).toBe(true);

    movePointer(world, 100, 660);
    expect(has(world, CLASS_FOOTER_OFF)).toBe(false);
    movePointer(world, 908, 660);
    expect(has(world, CLASS_FOOTER_OFF), "and puts a shown footer away").toBe(
      true
    );
  });

  it("summons neither bar while the progress bar is being dragged", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      profile: { headerMode: "overlay", footerMode: "overlay" },
    });
    await settle();
    const { progress } = stubBars(world);
    const track = progress.querySelector(
      ".manga-reader-progress-track"
    ) as HTMLElement;
    layOut(track, { left: 0, top: 682, width: 800, height: 16 });

    track.dispatchEvent(
      new MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: 400,
        clientY: 690,
      })
    );
    movePointer(world, 100, 20);
    expect(has(world, CLASS_HEADER_OFF), "the header stays down").toBe(true);
    movePointer(world, 100, 660);
    expect(has(world, CLASS_FOOTER_OFF), "the footer stays down").toBe(true);

    document.dispatchEvent(
      new MouseEvent("mouseup", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: 400,
        clientY: 690,
      })
    );
    await settle();
    movePointer(world, 100, 660);
    expect(
      has(world, CLASS_FOOTER_OFF),
      "and can come back after release"
    ).toBe(false);
  });

  it("keeps the header up while one of its menus is open", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      profile: { headerMode: "overlay" },
    });
    await settle();
    stubBars(world);
    movePointer(world, 100, 20);
    const settingsButton = lightboxOf(world).querySelector(
      '.manga-reader-menu-button[data-opens="settings"]'
    ) as HTMLElement;
    settingsButton.click();
    await settle();
    vi.useFakeTimers();

    movePointer(world, 500, 300);
    vi.advanceTimersByTime(CHROME_HOVER_HIDE_MS);
    expect(has(world, CLASS_HEADER_OFF), "the open panel pins the header").toBe(
      false
    );

    movePointer(world, 100, 690);
    vi.advanceTimersByTime(CHROME_HOVER_HIDE_MS);
    expect(
      has(world, CLASS_HEADER_OFF),
      "even when the pointer crosses the progress bar"
    ).toBe(false);

    vi.useRealTimers();
    displayOf(world).dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
    await settle();
    expect(
      lightboxOf(world).querySelector(".manga-reader-menu-settings.show"),
      "the outside click closes only the menu"
    ).toBeNull();
    await new Promise((resolve) =>
      setTimeout(resolve, CHROME_HOVER_HIDE_MS + 30)
    );
    expect(has(world, CLASS_HEADER_OFF)).toBe(true);
  });

  it("brings a reserve bar back when its empty strip is clicked", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      profile: { headerMode: "reserve", footerMode: "reserve" },
    });
    await settle();
    expect(has(world, CLASS_HEADER_OFF)).toBe(true);
    expect(has(world, CLASS_FOOTER_OFF)).toBe(true);

    headerOf(world).dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
    expect(has(world, CLASS_HEADER_OFF)).toBe(false);
    expect(has(world, CLASS_FOOTER_OFF)).toBe(true);

    footerOf(world).dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
    expect(has(world, CLASS_FOOTER_OFF)).toBe(false);
  });
});

describe("touching a hidden bar", () => {
  it("reveals the bar under the tap without turning the page", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      profile: { headerMode: "overlay", footerMode: "overlay" },
    });
    await settle();
    stubBars(world);
    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });
    layOutPage(view, { left: 0, top: 0, width: 900, height: 600 });

    tap(world, 800, 20);
    await settle();
    expect(has(world, CLASS_HEADER_OFF)).toBe(false);
    expect(has(world, CLASS_FOOTER_OFF)).toBe(true);
    expect(drawn(), "the right third did not turn the page").toStrictEqual([
      "/image/401/image",
    ]);

    tap(world, 800, 300);
    await settle();
    expect(has(world, CLASS_HEADER_OFF), "a tap on the page puts it away").toBe(
      true
    );
    expect(drawn(), "and does not turn the page either").toStrictEqual([
      "/image/401/image",
    ]);

    tap(world, 800, 300);
    await settle();
    expect(drawn(), "a tap with no bar up turns the page").toStrictEqual([
      "/image/402/image",
    ]);

    tap(world, 100, 680);
    await settle();
    expect(has(world, CLASS_FOOTER_OFF)).toBe(false);
    expect(has(world, CLASS_HEADER_OFF)).toBe(true);
    expect(
      drawn(),
      "the left third at the bottom reveals the footer"
    ).toStrictEqual(["/image/402/image"]);
  });

  it("does not let the reveal tap activate a control on the revealed bar", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      profile: { footerMode: "overlay" },
    });
    await settle();
    stubBars(world);

    tap(world, 100, 680);
    expect(has(world, CLASS_FOOTER_OFF)).toBe(false);

    const link = footerOf(world).querySelector(".image-link") as HTMLElement;
    const swallowed = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
    });
    link.dispatchEvent(swallowed);
    expect(
      swallowed.defaultPrevented,
      "the click that follows the revealing tap is consumed"
    ).toBe(true);

    link.dispatchEvent(pointer("pointerdown", { id: 2, x: 100, y: 680 }));
    const later = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
    });
    link.dispatchEvent(later);
    expect(later.defaultPrevented, "a later tap reaches the control").toBe(
      false
    );
  });

  it("puts a revealed bar away after a few seconds without touching it", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      profile: { headerMode: "overlay" },
    });
    await settle();
    stubBars(world);
    vi.useFakeTimers();

    tap(world, 100, 20);
    expect(has(world, CLASS_HEADER_OFF)).toBe(false);
    vi.advanceTimersByTime(CHROME_TOUCH_IDLE_MS - 1);
    expect(has(world, CLASS_HEADER_OFF)).toBe(false);
    vi.advanceTimersByTime(1);
    expect(has(world, CLASS_HEADER_OFF)).toBe(true);
  });
});
