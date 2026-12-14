// @vitest-environment jsdom
/**
 * A gallery read by its **physical files**.
 *
 * Ported from `tests/reader/18-physical.js`. The reader's pages are the files the
 * gallery contains, so content that appears twice is shown twice — and the exact
 * occurrence on screen is found by the file id in the slide's URL, which an image
 * id cannot say.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { drawn, startReader } from "../support/reader";
import { settings } from "../../src/core/settings";

beforeEach(() => {
  resetClient();
  settings.readerTakeover = true;
  settings.physicalPages = true;
});

afterEach(() => {
  settings.physicalPages = false;
});

describe("a gallery of files", () => {
  it("counts the files, and finds the occurrence on screen exactly", async () => {
    const world = await startReader({
      galleryId: "74",
      ids: ["901", "902", "901", "903"],
      fragments: [null, null, "f903", null],
      at: 3,
      total: 4,
      physical: [
        { fileId: "f901", imageId: "901" },
        { fileId: "f902", imageId: "902" },
        { fileId: "f903", imageId: "901" },
        { fileId: "f904", imageId: "903" },
      ],
    });

    expect(
      drawn(),
      "the page the lightbox names by file id is the one drawn"
    ).toStrictEqual(["/image/901/image"]);
    expect(
      world.box.lightbox.querySelector(".manga-reader-counter")?.textContent,
      "four physical pages, not three images"
    ).toBe("3 / 4");
  });
});
