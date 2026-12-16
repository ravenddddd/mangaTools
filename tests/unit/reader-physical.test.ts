// @vitest-environment jsdom
/**
 * A gallery read by its **physical files**.
 *
 * Ported from `tests/reader/18-physical.js`. The reader's pages are the files the
 * gallery contains, so content that appears twice is shown twice — and the exact
 * occurrence on screen is found by the file id in the slide's URL, which an image
 * id cannot say.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { drawn, settle, startReader } from "../support/reader";
import { settings } from "../../src/core/settings";

const FILES = [
  { fileId: "f901", imageId: "901" },
  { fileId: "f902", imageId: "902" },
  { fileId: "f903", imageId: "901" },
  { fileId: "f904", imageId: "903" },
];

const CHAPTERS = JSON.stringify({
  v: 1,
  chapters: [
    { title: "A", files: ["f901"], images: ["901"] },
    { title: "B", files: ["f903", "f904"], images: ["901", "903"] },
  ],
});

beforeEach(() => {
  resetClient();
  settings.readerTakeover = true;
});

describe("a gallery of files", () => {
  it("counts the files, and finds the occurrence on screen exactly", async () => {
    const world = await startReader({
      galleryId: "74",
      ids: ["901", "902", "901", "903"],
      fragments: [null, null, "f903", null],
      at: 3,
      total: 4,
      physical: FILES,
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

  it("shows file-identity chapters on a canonical path list", async () => {
    const world = await startReader({
      galleryId: "75",
      ids: ["901", "902", "901", "903"],
      fragments: ["f901", "f902", "f903", "f904"],
      at: 3,
      total: 4,
      physical: FILES,
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    await settle();

    const menu = world.box.lightbox.querySelector(
      ".manga-reader-chapter-menu"
    ) as HTMLElement;
    expect(
      menu,
      "chapters are shown on a canonical physical list"
    ).toBeTruthy();
    (
      menu.querySelector(".manga-reader-menu-button") as HTMLButtonElement
    ).click();
    await settle();
    expect(
      [...menu.querySelectorAll(".manga-reader-chapter-name")].map(
        (item) => item.textContent
      )
    ).toStrictEqual(["A", "B"]);
  });

  it("aligns a deduplicated Images-tab click to the first file occurrence", async () => {
    const world = await startReader({
      galleryId: "76",
      ids: ["901", "902", "903"],
      at: 3,
      total: 3,
      physical: FILES,
    });

    expect(
      drawn(),
      "clicking image 903 opens its first physical occurrence"
    ).toStrictEqual(["/image/903/image"]);
    expect(
      world.box.lightbox.querySelector(".manga-reader-counter")?.textContent,
      "the physical position after the preceding duplicate"
    ).toBe("4 / 4");
  });

  it("hides chapters on non-path orders and filtered lists", async () => {
    for (const search of ["?sortby=date", "?q=featured"]) {
      const world = await startReader({
        galleryId: search.includes("date") ? "77" : "78",
        ids: ["401", "402"],
        at: 1,
        search,
        customFields: {
          "plugin.mangaTools.chapters": JSON.stringify({
            v: 1,
            chapters: [
              { title: "A", files: ["401"], images: ["401"] },
              { title: "B", files: ["402"], images: ["402"] },
            ],
          }),
        },
      });
      await settle();
      expect(
        world.box.lightbox.querySelector(".manga-reader-chapter-menu"),
        "projected lists do not show chapters"
      ).toBeNull();
    }
  });
});
