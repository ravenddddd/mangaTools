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
import { resetClient, storeOf } from "./fakes/store";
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

/**
 * A gallery whose Stash path order puts a shared image first, while its files
 * start at another image. Stash's first image is 904, which is physical page 4.
 */
const CARD_STASH_ORDER = ["904", "903", "902", "901"];
const CARD_FILES = [
  { fileId: "p00", imageId: "901" },
  { fileId: "p01", imageId: "902" },
  { fileId: "p02", imageId: "903" },
  { fileId: "p03", imageId: "904" },
  { fileId: "p04", imageId: "903" },
];

/** Opens the gallery from a gallery card on the list, via the clicked element */
async function openFromCard(galleryId: string, cardClick: string) {
  const world = await startReader({
    galleryId,
    ids: CARD_STASH_ORDER,
    at: 1,
    total: 4,
    physical: CARD_FILES,
    search: "?sortby=random_26544200&sortdir=desc",
    card: { click: cardClick },
  });
  await settle();

  return {
    counter: world.box.lightbox.querySelector(".manga-reader-counter")
      ?.textContent,
    drawn: drawn(),
  };
}

beforeEach(() => {
  resetClient();
  settings.readerTakeover = "manga";
  settings.manageChapters = true;
});

describe("a gallery of files", () => {
  it("uses deduplicated images when chapter management is off", async () => {
    settings.manageChapters = false;
    const world = await startReader({
      galleryId: "77",
      ids: ["901", "902", "903"],
      at: 2,
      total: 3,
      physical: FILES,
    });

    expect(
      world.box.lightbox.querySelector(".manga-reader-counter")?.textContent,
      "three deduplicated images, not four files"
    ).toBe("2 / 3");
    expect(drawn()).toStrictEqual(["/image/902/image"]);
  });

  it("keeps an unmarked gallery deduplicated in the all-galleries scope", async () => {
    settings.readerTakeover = "all";
    await storeOf([]);
    const world = await startReader({
      galleryId: "81",
      ids: ["901", "902", "903"],
      at: 1,
      total: 3,
      physical: FILES,
      marked: false,
    });

    expect(
      world.box.lightbox.querySelector(".manga-reader-counter")?.textContent,
      "the reader still takes over, with the deduplicated list"
    ).toBe("1 / 3");
    expect(drawn()).toStrictEqual(["/image/901/image"]);
  });

  it("re-reads a cached physical gallery when chapter management turns off", async () => {
    const first = await startReader({
      galleryId: "78",
      ids: ["901", "902", "903", "904"],
      at: 1,
      total: 4,
      physical: FILES,
    });
    expect(
      first.box.lightbox.querySelector(".manga-reader-counter")?.textContent
    ).toBe("1 / 4");

    settings.manageChapters = false;
    const second = await startReader({
      galleryId: "78",
      ids: ["901", "902", "903"],
      at: 1,
      total: 3,
      physical: FILES,
    });
    await settle();

    expect(
      second.box.lightbox.querySelector(".manga-reader-counter")?.textContent,
      "the cached physical pages are replaced by the deduplicated list"
    ).toBe("1 / 3");
  });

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

  it("starts at page one from a card's preview button", async () => {
    const opened = await openFromCard("79", ".preview-button button");

    expect(
      opened.counter,
      "the preview button asks for the gallery's first page"
    ).toBe("1 / 5");
    expect(opened.drawn).toStrictEqual(["/image/901/image"]);
  });

  it("keeps mapping other card pictures by the image they show", async () => {
    const opened = await openFromCard("80", ".preview-scrubber");

    expect(
      opened.counter,
      "the picture clicked is page 4, the first occurrence of image 904"
    ).toBe("4 / 5");
    expect(opened.drawn).toStrictEqual(["/image/904/image"]);
  });

  it("shows chapters for a Chapters-tab opening despite an Images-tab sort", async () => {
    const world = await startReader({
      galleryId: "79",
      ids: ["401", "402"],
      at: 2,
      search: "?sortby=date",
      canonicalOpening: true,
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

    expect(world.drawn).toStrictEqual(["/image/402/image"]);
    const menu = world.box.lightbox.querySelector(
      ".manga-reader-chapter-menu"
    ) as HTMLElement | null;
    expect(menu, "the canonical opening keeps its chapter menu").toBeTruthy();
    (
      menu?.querySelector(".manga-reader-menu-button") as HTMLButtonElement
    ).click();
    await settle();
    expect(
      [...(menu?.querySelectorAll(".manga-reader-chapter-name") || [])].map(
        (node) => node.textContent
      ),
      "the canonical opening keeps its chapters"
    ).toContain("B");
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
