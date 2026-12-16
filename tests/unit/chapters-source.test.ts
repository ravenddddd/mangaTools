/**
 * Reading a gallery's chapters from an answer: the plugin's field wins when
 * readable, Stash's rows translate as the fallback, and the page identity comes
 * from the answer rather than the setting.
 */
import { describe, expect, it } from "vitest";
import { CHAPTER_FIELD_NAME } from "../../src/core/fields";
import { chaptersOf } from "../../src/features/chapters/chapters-source";
import type { MangaReaderPage } from "../../src/features/lightbox/layout/spreads";
import { PAGES } from "../support/chapters";

const DEDUPED: MangaReaderPage[] = ["901", "902", "903", "904"].map(
  (id): MangaReaderPage => ({ id, width: 1000, height: 1500 })
);

const fields = (chapters: unknown) => ({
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
    expect(got.chapters).toStrictEqual([{ title: "a", pages: ["f3", "f4"] }]);
    expect(got.hasOwn).toBe(true);
    expect(got.importable).toStrictEqual([]);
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
    expect(got.chapters).toStrictEqual([{ title: "a", pages: ["901", "904"] }]);
    expect(got.hasOwn).toBe(true);
  });

  it("converts legacy image-only rows to first occurrences", () => {
    const got = chaptersOf({
      customFields: fields({
        v: 1,
        chapters: [{ title: "legacy", images: ["901", "903"] }],
      }),
      stashChapters: [],
      pages: PAGES,
      pathIds: null,
      physical: true,
    });
    expect(got.chapters).toStrictEqual([
      { title: "legacy", pages: ["f1", "f4"] },
    ]);
  });

  it("translates Stash's rows, and offers the same list for import", () => {
    const got = chaptersOf({
      customFields: {},
      stashChapters: [
        { title: "one", image_index: 1 },
        { title: "two", image_index: 3 },
      ],
      pages: PAGES,
      pathIds: ["901", "902", "903"],
      physical: true,
    });
    const expected = [
      { title: "one", pages: ["f1", "f2"] },
      { title: "two", pages: ["f4"] },
    ];
    expect(got).toStrictEqual({
      chapters: expected,
      importable: expected,
      hasOwn: false,
    });
  });

  it("lets a cleared plugin list win over Stash's rows", () => {
    const got = chaptersOf({
      customFields: fields({ v: 1, chapters: [] }),
      stashChapters: [{ title: "stash", image_index: 1 }],
      pages: DEDUPED,
      pathIds: null,
      physical: false,
    });
    expect(got.chapters).toStrictEqual([]);
    expect(got.importable).toStrictEqual([
      { title: "stash", pages: ["901", "902", "903", "904"] },
    ]);
    expect(got.hasOwn).toBe(true);
  });
});
