// @vitest-environment jsdom
/**
 * What the reader claims, and what it leaves alone.
 *
 * Ported from `tests/reader/14-claiming.js`. The mark is the whole of what makes
 * a gallery this plugin's business: everything it could do on a gallery it does
 * not manage, it does not — not even read it, so nothing is reported about it
 * either.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { answers } from "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient, storeOf } from "./fakes/store";
import { container, startReader } from "../support/reader";
import { settings } from "../../src/core/settings";
import {
  claim,
  leaveUnmarked,
} from "../../src/features/lightbox/reader-gallery";
import { reader } from "../../src/features/lightbox/reader-state";
import {
  CLASS_ACTIVE,
  CLASS_TAKEOVER,
} from "../../src/features/lightbox/reader";

const IDS = ["401", "402", "403", "404", "405"];

beforeEach(() => {
  resetClient();
  settings.readerTakeover = "manga";
});

describe("claiming the lightbox", () => {
  it("claims a marked gallery", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    expect(world.box.lightbox.classList.contains("manga-reader-active")).toBe(
      true
    );
    expect(container()).toBeTruthy();
  });

  it("gives a gallery that is not manga nothing of ours", async () => {
    const world = await startReader({
      galleryId: "61",
      ids: IDS,
      at: 1,
      marked: false,
    });

    expect(
      world.box.lightbox.classList.contains("manga-reader-active"),
      "nothing of this plugin's is added to it"
    ).toBe(false);
    expect(container(), "and nothing is drawn over it").toBeNull();
  });

  it("claims an unmarked gallery in the all-galleries scope", async () => {
    settings.readerTakeover = "all";
    await storeOf([]);
    const world = await startReader({
      galleryId: "62",
      ids: IDS,
      at: 1,
      marked: false,
    });

    expect(
      world.box.lightbox.classList.contains("manga-reader-active"),
      "the reader takes over without the mark"
    ).toBe(true);
    expect(container()).toBeTruthy();
  });

  it("leaves a marked gallery to Stash when takeover is off", async () => {
    settings.readerTakeover = "off";
    const world = await startReader({ galleryId: "63", ids: IDS, at: 1 });

    expect(world.box.lightbox.classList.contains("manga-reader-active")).toBe(
      false
    );
    expect(container()).toBeNull();
  });

  it("releases a lightbox claimed before anything was drawn", () => {
    const lightbox = document.createElement("div");
    lightbox.className = "Lightbox";
    const previous = reader.root;
    reader.root = lightbox;
    claim(lightbox);
    try {
      leaveUnmarked(lightbox);
      for (const name of [CLASS_ACTIVE, CLASS_TAKEOVER]) {
        expect(lightbox.classList.contains(name)).toBe(false);
      }
    } finally {
      reader.root = previous;
    }
  });

  it("claims the next lightbox after the first one goes", async () => {
    const first = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    expect(first.box.lightbox.classList.contains("manga-reader-active")).toBe(
      true
    );

    // A second lightbox, on another marked gallery, with the first gone.
    const second = await startReader({ galleryId: "7", ids: IDS, at: 1 });
    expect(second.box.lightbox.classList.contains("manga-reader-active")).toBe(
      true
    );
    expect(document.querySelectorAll(".manga-reader-active").length).toBe(1);
  });

  it.each([
    ["click", { click: ".GalleryWallCard-img" }],
    ["keyboard", { key: "Enter" }],
  ] as const)("claims a lightbox opened from a wall card by %s", async (via, card) => {
    const world = await startReader({
      galleryId: "84",
      ids: IDS,
      at: 1,
      card: { ...card, kind: "wall" },
    });

    expect(
      world.box.lightbox.classList.contains("manga-reader-active"),
      `the wall's ${via} names the gallery just as the grid's card does`
    ).toBe(true);
    expect(container(), "and the reader draws over the lightbox").toBeTruthy();
  });
});

describe("the all-galleries scope on a scene page", () => {
  it("claims an image whose only gallery is unmarked", async () => {
    settings.readerTakeover = "all";
    answers.imageGalleries = { "301": ["70"] };
    await storeOf([]);

    await startReader({
      galleryId: "70",
      path: "/scenes/3",
      ids: ["301"],
      marked: false,
    });

    expect(container()).toBeTruthy();
  });

  it("leaves an image shared by several unmarked galleries to Stash", async () => {
    settings.readerTakeover = "all";
    answers.imageGalleries = { "302": ["70", "71"] };
    await storeOf([]);

    const world = await startReader({
      galleryId: "70",
      path: "/scenes/4",
      ids: ["302"],
      marked: false,
    });

    expect(world.container).toBeNull();
  });
});
