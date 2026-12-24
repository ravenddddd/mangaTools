/**
 * Reading a gallery's chapters from an answer: the plugin's field wins when
 * readable, Stash's rows translate as the fallback, and the page identity comes
 * from the answer rather than the setting.
 */
import { describe, expect, it } from "vitest";
import { CHAPTER_FIELD_NAME, MANGA_FIELD_NAME } from "../../src/core/fields";
import { settings } from "../../src/core/settings";
import { chaptersOf } from "../../src/features/chapters/chapters-source";
import type { MangaReaderPage } from "../../src/features/lightbox/layout/spreads";
import { PAGES } from "../support/chapters";

const DEDUPED: MangaReaderPage[] = ["901", "902", "903", "904"].map(
  (id): MangaReaderPage => ({ id, width: 1000, height: 1500 })
);

const MANGA = { [MANGA_FIELD_NAME]: "true" };
const fields = (chapters: unknown) => ({
  ...MANGA,
  [CHAPTER_FIELD_NAME]: JSON.stringify(chapters),
});

describe("a gallery's chapters from an answer", () => {
  it("reads a canonical file field when the pages are file occurrences", () => {
    const got = chaptersOf({
      customFields: fields({
        v: 1,
        chapters: [{ title: "a", files: ["f3", "f4"], images: ["901", "903"] }],
      }),
      stashChapters: [],
      pages: PAGES,
      pathIds: null,
      physical: true,
    });
    expect(got).toStrictEqual([{ title: "a", pages: ["f3", "f4"] }]);
  });

  it("reads image page ids for a gallery without a physical file list", () => {
    const got = chaptersOf({
      customFields: fields({
        v: 1,
        chapters: [
          { title: "a", files: ["901", "904"], images: ["901", "904"] },
        ],
      }),
      stashChapters: [],
      pages: DEDUPED,
      pathIds: null,
      physical: false,
    });
    expect(got).toStrictEqual([{ title: "a", pages: ["901", "904"] }]);
  });

  it("translates Stash's rows when there is no plugin field", () => {
    const got = chaptersOf({
      customFields: MANGA,
      stashChapters: [
        { title: "one", image_index: 1 },
        { title: "two", image_index: 3 },
      ],
      pages: PAGES,
      pathIds: ["901", "902", "903"],
      physical: true,
    });
    expect(got).toStrictEqual([
      { title: "one", pages: ["f1", "f2"] },
      { title: "two", pages: ["f4"] },
    ]);
  });

  it("lets a cleared plugin list win over Stash's rows", () => {
    const got = chaptersOf({
      customFields: fields({ v: 1, chapters: [] }),
      stashChapters: [{ title: "stash", image_index: 1 }],
      pages: DEDUPED,
      pathIds: null,
      physical: false,
    });
    expect(got).toStrictEqual([]);
  });

  it("ignores the plugin field when chapter management is off", () => {
    const previous = {
      readerTakeover: settings.readerTakeover,
      manageChapters: settings.manageChapters,
    };
    const answer = {
      customFields: fields({
        v: 1,
        chapters: [{ title: "plugin", files: ["f1"], images: ["901"] }],
      }),
      stashChapters: [{ title: "stash", image_index: 1 }],
      pages: PAGES,
      pathIds: ["901", "902", "903"],
      physical: true,
    };
    const stash = [{ title: "stash", pages: ["f1", "f2", "f4"] }];
    try {
      for (const [readerTakeover, manageChapters, why] of [
        ["off", true, "without the lightbox takeover"],
        ["manga", false, "without chapter management"],
      ] as const) {
        settings.readerTakeover = readerTakeover;
        settings.manageChapters = manageChapters;
        expect(chaptersOf(answer), why).toStrictEqual(stash);
      }
    } finally {
      settings.readerTakeover = previous.readerTakeover;
      settings.manageChapters = previous.manageChapters;
    }
  });

  it("ignores the plugin field for an unmarked gallery in the all-galleries scope", () => {
    const previous = {
      readerTakeover: settings.readerTakeover,
      manageChapters: settings.manageChapters,
    };
    try {
      settings.readerTakeover = "all";
      settings.manageChapters = true;
      const got = chaptersOf({
        customFields: {
          [CHAPTER_FIELD_NAME]: JSON.stringify({
            v: 1,
            chapters: [{ title: "plugin", files: ["f1"], images: ["901"] }],
          }),
        },
        stashChapters: [{ title: "stash", image_index: 1 }],
        pages: PAGES,
        pathIds: ["901", "902", "903"],
        physical: true,
      });
      expect(got).toStrictEqual([
        { title: "stash", pages: ["f1", "f2", "f4"] },
      ]);
    } finally {
      settings.readerTakeover = previous.readerTakeover;
      settings.manageChapters = previous.manageChapters;
    }
  });
});
