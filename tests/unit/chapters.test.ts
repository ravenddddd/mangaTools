/**
 * The chapter list: what a stored value is, how Stash's own rows translate into
 * it, where each chapter falls on screen, and the arithmetic of editing one.
 *
 * Ported from `tests/reader/09-chapters.js`. Everything below is a pure
 * function — the tab, the form and the lightbox's menu that call them are DOM
 * work and stay in the old section until the DOM batch.
 */
import { describe, expect, it } from "vitest";
import {
  addChapterAt,
  addChaptersAt,
  chaptersFromStash,
  moveChapterStart,
  parseChapterList,
  parseChapters,
  placeChapters,
  readChapters,
  removeChapterAt,
  removeChapterStartingAt,
  renameChapterAt,
  serializeChapters,
} from "../../src/features/chapters/chapters";
import type { MangaReaderPage } from "../../src/features/lightbox/layout/spreads";

const page = (id: string): MangaReaderPage => ({
  id,
  width: 1000,
  height: 1500,
});
const pagesOf = (...ids: string[]) => ids.map((id) => page(String(id)));
const stored = (value: unknown) => parseChapters(JSON.stringify(value));

/** A list as `title:images` — the shape the editing assertions read */
const shape = (
  chapters: { title: string; images: string[] }[] | null
): string[] => (chapters || []).map((c) => c.title + ":" + c.images.join(","));

describe("a stored chapter list", () => {
  it("reads back what this plugin wrote, ids as strings either way", () => {
    expect(
      stored({
        v: 1,
        chapters: [
          { title: "開幕", images: ["703", "701"] },
          { title: "中盤", images: [705] },
        ],
      })
    ).toStrictEqual([
      { title: "開幕", images: ["703", "701"] },
      { title: "中盤", images: ["705"] },
    ]);
    expect(
      stored({ v: 1, chapters: [] }),
      "an empty list is a gallery whose chapters were cleared"
    ).toStrictEqual([]);
  });

  it("refuses a version it does not know rather than guessing", () => {
    expect(stored({ v: 3, chapters: [{ images: ["1"] }] })).toBeNull();
  });

  it("reads a file-identity list by which pages are being counted", () => {
    const value = {
      v: 2,
      chapters: [{ images: ["1"], files: ["11"] }],
    };
    expect(
      stored(value),
      "with physical pages off it uses the images, so turning the setting off " +
        "does not lose the chapters"
    ).toStrictEqual([{ title: "", images: ["1"] }]);
    expect(
      parseChapters(JSON.stringify(value), true),
      "…and with them on it uses the files"
    ).toStrictEqual([{ title: "", images: ["11"] }]);
  });

  it("is null when there is nothing readable to read", () => {
    expect(parseChapters(null)).toBeNull();
    expect(parseChapters("")).toBeNull();
    expect(parseChapters("not json")).toBeNull();
  });

  it("keeps a chapter as far as it can be read", () => {
    expect(
      stored({
        v: 1,
        chapters: [
          { title: "x" },
          { title: "kept", images: [] },
          { title: "mixed", images: ["9", null, "10"] },
          "nonsense",
          null,
        ],
      })
    ).toStrictEqual([
      { title: "kept", images: [] },
      { title: "mixed", images: ["9", "10"] },
    ]);
  });
});

describe("Stash's own chapters", () => {
  it("expands each start into the run up to the next one", () => {
    expect(
      chaptersFromStash(
        [
          { title: "二", image_index: 5 },
          { title: "一", image_index: 1 },
        ],
        ["708", "707", "706", "705", "704", "703", "702", "701"]
      )
    ).toStrictEqual([
      { title: "一", images: ["708", "707", "706", "705"] },
      { title: "二", images: ["704", "703", "702", "701"] },
    ]);
    expect(
      chaptersFromStash(
        [{ title: "only", image_index: 3 }],
        ["a", "b", "c", "d"]
      )
    ).toStrictEqual([{ title: "only", images: ["c", "d"] }]);
  });

  it("drops a chapter pointing past the end, and none at all is none", () => {
    expect(
      chaptersFromStash([{ title: "gone", image_index: 99 }], ["1", "2", "3"])
    ).toStrictEqual([]);
    expect(chaptersFromStash(null, ["1"])).toStrictEqual([]);
  });
});

describe("where a chapter falls on screen", () => {
  const pages = pagesOf("701", "702", "703", "704", "705", "706", "707", "708");
  const placed = placeChapters(
    [
      // Written out of order on purpose: the array is a set.
      { title: "開幕", images: ["704", "702"] },
      { title: "中盤", images: ["708", "705", "706"] },
      { title: "not here", images: ["999"] },
      { title: "empty", images: [] },
    ],
    pages
  );

  it("places each at its earliest page in this order", () => {
    expect(placed.map((c) => [c.title, c.at])).toStrictEqual([
      ["開幕", 1],
      ["中盤", 4],
    ]);
    expect(
      placeChapters(
        [
          { title: "後", images: ["705"] },
          { title: "前", images: ["701"] },
        ],
        pages
      ).map((c) => c.title),
      "the list's own order does not decide — the screen does"
    ).toStrictEqual(["前", "後"]);
  });

  it("keeps the images it was given, and runs to its own last page", () => {
    expect(placed[0].images).toStrictEqual(["704", "702"]);
    expect(placed.map((c) => [c.at, c.to])).toStrictEqual([
      [1, 3],
      [4, 7],
    ]);
  });
});

describe("writing a list", () => {
  const list = [
    { title: "開幕", images: ["703", "701"] },
    { title: "中盤", images: ["705"] },
  ];

  it("writes the field's own JSON, in a literal key order", () => {
    expect(serializeChapters(list)).toBe(
      '{"v":1,"chapters":[{"title":"開幕","images":["703","701"]},' +
        '{"title":"中盤","images":["705"]}]}'
    );
  });

  it("round-trips, and is a fixed point", () => {
    expect(parseChapters(serializeChapters(list))).toStrictEqual(list);
    expect(
      serializeChapters(parseChapters(serializeChapters(list))!),
      "a second edit of the same gallery is a no-op rather than a rewrite"
    ).toBe(serializeChapters(list));
  });

  it("writes a cleared list as a list, not as nothing", () => {
    expect(serializeChapters([])).toBe('{"v":1,"chapters":[]}');
  });
});

describe("editing a list, as arithmetic", () => {
  // Everything the chapter form does is one of these: a page id and the order
  // the pages are in, never an index into a list — the tab reads path order and
  // the lightbox reads whatever the reader sorted by.
  const order = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
  const list = () => [
    { title: "A", images: ["1", "2", "3"] },
    { title: "B", images: ["4", "5", "6"] },
    { title: "C", images: ["7", "8", "9", "10"] },
  ];
  const gapped = [
    { title: "A", images: ["1", "2", "3"] },
    { title: "C", images: ["7", "8", "9", "10"] },
  ];

  it("adds a chapter at a page, taking the run after it", () => {
    expect(shape(addChapterAt(list(), order, "5", "new"))).toStrictEqual([
      "A:1,2,3",
      "B:4",
      "new:5,6",
      "C:7,8,9,10",
    ]);
    expect(
      shape(addChapterAt(list(), order, "8", "new")),
      "a chapter near the end runs to the end of the gallery"
    ).toStrictEqual(["A:1,2,3", "B:4,5,6", "C:7", "new:8,9,10"]);
    expect(
      addChapterAt(list(), order, "4", "new"),
      "a page a chapter already begins at is nothing to create"
    ).toBeNull();
    expect(addChapterAt(list(), order, "99", "new")).toBeNull();
    expect(
      shape(addChapterAt(gapped, order, "5", "new")),
      "a chapter can begin on pages nobody owns, and takes only the run that follows"
    ).toStrictEqual(["A:1,2,3", "new:5,6", "C:7,8,9,10"]);
  });

  it("renames the chapter that begins at a page, and nothing else", () => {
    expect(shape(renameChapterAt(list(), order, "7", "renamed"))).toStrictEqual(
      ["A:1,2,3", "B:4,5,6", "renamed:7,8,9,10"]
    );
    expect(renameChapterAt(list(), order, "5", "renamed")).toBeNull();
    expect(
      renameChapterAt(
        [{ title: "odd", images: ["1", "3", "4"] }],
        order,
        "1",
        "x"
      ),
      "renaming is not a reason to re-cut a chapter"
    ).toStrictEqual([{ title: "x", images: ["1", "3", "4"] }]);
  });

  it("moves a start, and refuses one that would empty a chapter", () => {
    expect(shape(moveChapterStart(list(), order, "4", "6"))).toStrictEqual([
      "A:1,2,3,4,5",
      "B:6",
      "C:7,8,9,10",
    ]);
    expect(shape(moveChapterStart(list(), order, "7", "5"))).toStrictEqual([
      "A:1,2,3",
      "B:4",
      "C:5,6,7,8,9,10",
    ]);
    expect(moveChapterStart(list(), order, "4", "7")).toBeNull();
    expect(moveChapterStart(list(), order, "5", "6")).toBeNull();
    expect(moveChapterStart(list(), order, "4", "99")).toBeNull();
  });

  it("removes a chapter, releasing its pages to no chapter at all", () => {
    const removed = removeChapterAt(list(), order, "5");
    expect(
      shape(removed),
      "deleting a chapter is not moving a boundary"
    ).toStrictEqual(["A:1,2,3", "C:7,8,9,10"]);
    expect(removed?.some((chapter) => chapter.images.includes("5"))).toBe(
      false
    );
    expect(removeChapterAt(list(), order, "99")).toBeNull();
    expect(removeChapterAt(gapped, order, "5")).toBeNull();
  });

  it("removes by start when the form asks what it was opened on", () => {
    expect(shape(removeChapterStartingAt(list(), order, "4"))).toStrictEqual([
      "A:1,2,3",
      "C:7,8,9,10",
    ]);
    expect(
      removeChapterStartingAt(list(), order, "5"),
      "a page no chapter begins at is not a chapter to delete, though B holds it"
    ).toBeNull();
    expect(removeChapterStartingAt(list(), order, "99")).toBeNull();
  });

  it("never throws away a chapter it was not asked to", () => {
    const stranded = [
      { title: "here", images: ["1", "2"] },
      { title: "gone", images: ["901", "902"] },
    ];
    const survived = (chapters: { title: string }[] | null) =>
      chapters ? chapters.map((c) => c.title) : null;

    expect(survived(addChapterAt(stranded, order, "2", "new"))).toStrictEqual([
      "here",
      "new",
      "gone",
    ]);
    expect(survived(moveChapterStart(stranded, order, "1", "2"))).toStrictEqual(
      ["here", "gone"]
    );
    expect(survived(renameChapterAt(stranded, order, "1", "x"))).toStrictEqual([
      "x",
      "gone",
    ]);
  });
});

describe("a pasted list", () => {
  it("takes decoration off and keeps content", () => {
    expect(
      parseChapterList(
        [
          "収録作品",
          "",
          "・図書室ノ彼女　1(RJ242738)",
          "・図書室ノ彼女　2(RJ260594)",
          "・描き下ろしおまけ漫画(10P)",
        ].join("\n")
      )
    ).toStrictEqual([
      "収録作品",
      "図書室ノ彼女　1(RJ242738)",
      "図書室ノ彼女　2(RJ260594)",
      "描き下ろしおまけ漫画(10P)",
    ]);
    expect(
      parseChapterList(
        "■肛福家族 全3話\n■エピローグ（描き下ろし）\nはだかぐらし(全7話)"
      )
    ).toStrictEqual([
      "肛福家族 全3話",
      "エピローグ（描き下ろし）",
      "はだかぐらし(全7話)",
    ]);
    expect(
      parseChapterList("『題名』\n【「入れ子」】\n[かっこ]\n（まる）")
    ).toStrictEqual(["題名", "入れ子", "かっこ", "まる"]);
    expect(parseChapterList("  \n\n【】\n・ \n題名\n")).toStrictEqual(["題名"]);
    expect(parseChapterList("")).toStrictEqual([]);
    expect(
      parseChapterList("(C104新刊)付き 前後編"),
      "nor does it touch brackets that are not wrapping the whole line"
    ).toStrictEqual(["(C104新刊)付き 前後編"]);
  });
});

describe("many chapters at once", () => {
  const order = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
  const entries = [
    { pageId: "3", title: "一" },
    { pageId: "6", title: "二" },
    { pageId: "9", title: "三" },
  ];

  it("gives each the run from its page to the next one's", () => {
    expect(shape(addChaptersAt([], order, entries))).toStrictEqual([
      "一:3,4,5",
      "二:6,7,8",
      "三:9,10",
    ]);
    expect(
      shape(addChaptersAt([], order, [...entries].reverse())),
      "the order they were given in does not matter"
    ).toStrictEqual(shape(addChaptersAt([], order, entries)));
  });

  it("refuses a duplicate start, or a page the gallery has not got", () => {
    expect(
      addChaptersAt([], order, [
        { pageId: "3", title: "一" },
        { pageId: "3", title: "又一" },
      ])
    ).toBeNull();
    expect(
      addChaptersAt([], order, [
        { pageId: "3", title: "一" },
        { pageId: "99", title: "二" },
      ]),
      "one page the gallery does not have loses the whole list, not half of it"
    ).toBeNull();
  });
});

describe("the field's two identities", () => {
  // The physical mode stores file ids and keeps the image ids beside them, so a
  // reader with the setting off still draws the right chapters. The conversion is
  // one-way-safe: each image becomes its first occurrence, because an
  // image-level chapter could only ever have meant "this image".
  const PAGES: MangaReaderPage[] = [
    { id: "f1", imageId: "901", width: 1000, height: 1500 },
    { id: "f2", imageId: "902", width: 1000, height: 1500 },
    { id: "f3", imageId: "901", width: 1000, height: 1500 },
    { id: "f4", imageId: "903", width: 1000, height: 1500 },
  ];
  const v1 = JSON.stringify({
    v: 1,
    chapters: [{ title: "a", images: ["901", "903"] }],
  });

  it("reads a v1 field into file ids when physical pages are on", () => {
    expect(
      readChapters(v1, PAGES, true),
      "each image becomes its first occurrence"
    ).toStrictEqual([{ title: "a", images: ["f1", "f4"] }]);
    expect(
      readChapters(v1, PAGES, false),
      "…and is untouched with them off"
    ).toStrictEqual([{ title: "a", images: ["901", "903"] }]);
  });

  it("writes v2 with both identities, and reads each back by the setting", () => {
    const v2 = serializeChapters(
      [{ title: "b", images: ["f3", "f4"] }],
      true,
      PAGES
    );
    expect(v2).toBe(
      '{"v":2,"chapters":[{"title":"b","files":["f3","f4"],' +
        '"images":["901","903"]}]}'
    );
    expect(
      parseChapters(v2, true),
      "with physical pages on, the files are the membership"
    ).toStrictEqual([{ title: "b", images: ["f3", "f4"] }]);
    expect(
      parseChapters(v2, false),
      "with them off, the images are"
    ).toStrictEqual([{ title: "b", images: ["901", "903"] }]);
  });

  it("still writes exactly v1 with the setting off", () => {
    expect(
      serializeChapters([{ title: "c", images: ["901"] }], false, PAGES)
    ).toBe('{"v":1,"chapters":[{"title":"c","images":["901"]}]}');
  });
});
