// @vitest-environment jsdom
/**
 * The reading settings, and what changing one does at once.
 *
 * Ported from `tests/reader/07-reader-settings.js`. The offset key and the switch
 * in the options menu are the same setting: both routes go through the one place
 * that sets it, which is why the switch says so after the key.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { drawn, press, settle, startReader, turn } from "../support/reader";

const IDS = ["401", "402", "403", "404", "405"];

beforeEach(() => {
  resetClient();
});

describe("the pairing offset", () => {
  it("is the offset key, and the menu's switch agrees", async () => {
    const world = await startReader({
      galleryId: "36",
      ids: IDS,
      at: 1,
      mode: "double",
    });

    // The second screen, where the two layouts differ: without the offset its
    // screen is 2+3, and with it page 2 stands alone.
    turn(world.box);
    await settle();
    const before = drawn();
    expect(before).toStrictEqual(["/image/402/image", "/image/403/image"]);

    press("o");
    await settle();
    expect(
      drawn(),
      "the escape hatch for a page taken for a spread that was not one"
    ).toStrictEqual(["/image/402/image"]);
    expect(
      (
        world.box.lightbox.querySelector(
          "#manga-reader-offset"
        ) as HTMLInputElement
      ).checked,
      "the switch says so, because both routes go through one place"
    ).toBe(true);

    press("o");
    await settle();
    expect(drawn(), "and shifts it back").toStrictEqual(before);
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

    // The other half of the pair: a press on the half already chosen says nothing.
    (
      world.box.lightbox.querySelector(
        "#manga-reader-single-page"
      ) as HTMLElement
    ).click();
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

  it("only shows the pairing options in double-page mode", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const pairingRows = [
      "manga-reader-cover-alone",
      "manga-reader-detect-spreads",
      "manga-reader-offset",
    ].map(
      (id) =>
        world.box.lightbox
          .querySelector("#" + id)
          ?.closest(".manga-reader-row") as HTMLElement
    );
    const hidden = () =>
      pairingRows.map((row) => row.hasAttribute("data-manga-reader-hidden"));

    expect(hidden(), "single-page mode hides the pairing rows").toStrictEqual([
      true,
      true,
      true,
    ]);

    (
      world.box.lightbox.querySelector(
        "#manga-reader-double-page"
      ) as HTMLElement
    ).click();
    await settle();
    expect(hidden(), "double-page mode shows the pairing rows").toStrictEqual([
      false,
      false,
      false,
    ]);

    (
      world.box.lightbox.querySelector("#manga-reader-scroll") as HTMLElement
    ).click();
    await settle();
    expect(hidden(), "scroll mode hides the pairing rows").toStrictEqual([
      true,
      true,
      true,
    ]);
  });
});
