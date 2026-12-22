// @vitest-environment jsdom
/**
 * The reading settings, and what changing one does at once.
 *
 * Ported from `tests/reader/07-reader-settings.js`. The cover-alone switch rewrites
 * the pairing at once, and the pairing rows only appear in double-page mode.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import { mutations } from "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { drawn, settle, startReader, turn } from "../support/reader";
import { settings } from "../../src/core/settings";

const IDS = ["401", "402", "403", "404", "405"];

const settingControl = (
  world: Awaited<ReturnType<typeof startReader>>,
  id: string
) => world.box.lightbox.querySelector("#" + id) as HTMLElement;

const clickSetting = (
  world: Awaited<ReturnType<typeof startReader>>,
  id: string
) => settingControl(world, id).click();

const flipProfile = (direction = "ltr") => ({ direction, animation: "flip" });

const sideOf = (world: Awaited<ReturnType<typeof startReader>>) =>
  world.container?.classList.contains("is-side-left")
    ? "left"
    : world.container?.classList.contains("is-side-right")
      ? "right"
      : null;

beforeEach(() => {
  resetClient();
});

describe("the cover-alone switch", () => {
  it("re-pairs the gallery when toggled", async () => {
    const world = await startReader({
      galleryId: "36",
      ids: IDS,
      at: 1,
      mode: "double",
    });

    // The second screen, where the two layouts differ: with the cover alone its
    // screen is 2+3, and paired it moves to 1+2.
    turn(world.box);
    await settle();
    const before = drawn();
    expect(before).toStrictEqual(["/image/402/image", "/image/403/image"]);

    clickSetting(world, "manga-reader-cover-alone");
    await settle();
    expect(drawn(), "the cover joins the first page").toStrictEqual([
      "/image/401/image",
      "/image/402/image",
    ]);
    expect(
      (settingControl(world, "manga-reader-cover-alone") as HTMLInputElement)
        .checked
    ).toBe(false);

    clickSetting(world, "manga-reader-cover-alone");
    await settle();
    expect(drawn(), "and puts the cover back on its own").toStrictEqual(before);
  });
});

describe("a lone page", () => {
  const openDouble = (profile: Record<string, unknown>) =>
    startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
      profile,
    });

  it("sits on its half only for the flip animation", async () => {
    expect(sideOf(await openDouble(flipProfile()))).toBe("right");
    expect(
      sideOf(await openDouble({ direction: "ltr", animation: "fade" }))
    ).toBeNull();
  });

  it("follows animation changes at once", async () => {
    const world = await openDouble({ direction: "ltr", animation: "fade" });
    expect(sideOf(world)).toBeNull();

    clickSetting(world, "manga-reader-animation-flip");
    await settle();
    expect(sideOf(world)).toBe("right");

    clickSetting(world, "manga-reader-animation-fade");
    await settle();
    expect(sideOf(world)).toBeNull();
  });
});

describe("the pairing itself", () => {
  it("leaves one page a screen when it is turned off", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
    });

    turn(world.box);
    await settle();
    expect(drawn(), "drawing pairs first").toStrictEqual([
      "/image/402/image",
      "/image/403/image",
    ]);

    const before = drawn();
    const loaded = settings.settingsLoaded;
    settings.settingsLoaded = true;
    const beforeWrites = mutations.length;
    clickSetting(world, "manga-reader-double-page");
    await settle();
    settings.settingsLoaded = loaded;
    expect(
      drawn(),
      "pressing the chosen mode again changes nothing"
    ).toStrictEqual(before);
    expect(mutations.length, "and writes no setting").toBe(beforeWrites);

    // Switching to single leaves the page the reader is in standing alone.
    clickSetting(world, "manga-reader-single-page");
    await settle();

    expect(
      drawn(),
      "with the pairing off the page the reader is in stands alone"
    ).toStrictEqual(["/image/402/image"]);
    expect(
      world.box.lightbox.classList.contains("manga-reader-active"),
      "in the same lightbox, still drawn by this plugin"
    ).toBe(true);
  });

  it("puts a lone page on the side its turn begins or ends", async () => {
    const ltr = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
      profile: flipProfile(),
    });
    expect(sideOf(ltr)).toBe("right");

    const rtl = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
      profile: flipProfile("rtl"),
    });
    expect(sideOf(rtl)).toBe("left");

    const last = await startReader({
      galleryId: "8",
      ids: IDS.slice(0, 4),
      at: 4,
      mode: "double",
      profile: flipProfile(),
    });
    expect(sideOf(last)).toBe("left");

    const single = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    expect(sideOf(single)).toBeNull();
  });

  it("only shows the pairing options in double-page mode", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const pairingIds = [
      "manga-reader-cover-alone",
      "manga-reader-detect-spreads",
    ];
    const present = () =>
      pairingIds.map(
        (id) => world.box.lightbox.querySelector("#" + id) !== null
      );

    expect(
      present(),
      "single-page mode does not draw the pairing rows"
    ).toStrictEqual([false, false]);

    clickSetting(world, "manga-reader-double-page");
    await settle();
    expect(present(), "double-page mode draws the pairing rows").toStrictEqual([
      true,
      true,
    ]);

    clickSetting(world, "manga-reader-scroll");
    await settle();
    expect(
      present(),
      "scroll mode does not draw the pairing rows"
    ).toStrictEqual([false, false]);
  });
});
