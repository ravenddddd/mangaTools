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
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { container, startReader } from "../support/reader";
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

  it("releases a lightbox claimed before anything was drawn", () => {
    const lightbox = document.createElement("div");
    lightbox.className = "Lightbox";
    const previous = reader.root;
    reader.root = lightbox;
    claim(lightbox);
    try {
      leaveUnmarked(lightbox);
      expect(lightbox.classList.contains(CLASS_TAKEOVER)).toBe(false);
      expect(lightbox.classList.contains(CLASS_ACTIVE)).toBe(false);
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
});
