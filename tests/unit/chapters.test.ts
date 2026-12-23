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
  editChaptersAt,
  moveChapterStart,
  parseChapterLines,
  placeChapterList,
  placeChapters,
  readChapters,
  removeChapterStartingAt,
  renameChapterAt,
  serializeChapters,
} from "../../src/features/chapters/chapters";
import type { MangaReaderPage } from "../../src/features/lightbox/layout/spreads";
import { PAGES } from "../support/chapters";

const page = (id: string): MangaReaderPage => ({
  id,
  width: 1000,
  height: 1500,
});
const pagesOf = (...ids: string[]) => ids.map((id) => page(String(id)));
const stored = (value: unknown) =>
  readChapters(JSON.stringify(value), [], false);

/** A list as `title:images` — the shape the editing assertions read */
const shape = (
  chapters: { title: string; pages: string[] }[] | null
): string[] => (chapters || []).map((c) => c.title + ":" + c.pages.join(","));

describe("a stored chapter list", () => {
  it("reads back what this plugin wrote, ids as strings either way", () => {
    expect(
      stored({
        v: 1,
        chapters: [
          {
            title: "開幕",
            files: ["703", "701"],
            images: ["901", "902"],
          },
          { title: "中盤", files: [705], images: [903] },
        ],
      })
    ).toStrictEqual([
      { title: "開幕", pages: ["703", "701"] },
      { title: "中盤", pages: ["705"] },
    ]);
    expect(
      stored({ v: 1, chapters: [] }),
      "an empty list is a gallery whose chapters were cleared"
    ).toStrictEqual([]);
  });

  it("uses the canonical files key even when images differ", () => {
    expect(
      stored({
        v: 1,
        chapters: [{ title: "a", files: ["f3"], images: ["901"] }],
      })
    ).toStrictEqual([{ title: "a", pages: ["f3"] }]);
  });

  it("refuses a version it does not know rather than guessing", () => {
    expect(stored({ v: 3, chapters: [{ files: ["1"] }] })).toBeNull();
  });

  it("reads a pre-release file-identity v2 field as files", () => {
    const value = {
      v: 2,
      chapters: [{ files: ["11"], images: ["1"] }],
    };
    expect(readChapters(JSON.stringify(value), [], true)).toStrictEqual([
      { title: "", pages: ["11"] },
    ]);
  });

  it("is null when there is nothing readable to read", () => {
    expect(readChapters(null, [], false)).toBeNull();
    expect(readChapters("", [], false)).toBeNull();
    expect(readChapters("not json", [], false)).toBeNull();
  });

  it("keeps a chapter as far as it can be read", () => {
    expect(
      stored({
        v: 1,
        chapters: [
          { title: "x" },
          { title: "kept", files: [] },
          { title: "mixed", files: ["9", null, "10"] },
          { title: "legacy", images: ["11"] },
          "nonsense",
          null,
        ],
      })
    ).toStrictEqual([
      { title: "kept", pages: [] },
      { title: "mixed", pages: ["9", "10"] },
      { title: "legacy", pages: ["11"] },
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
      { title: "一", pages: ["708", "707", "706", "705"] },
      { title: "二", pages: ["704", "703", "702", "701"] },
    ]);
    expect(
      chaptersFromStash(
        [{ title: "only", image_index: 3 }],
        ["a", "b", "c", "d"]
      )
    ).toStrictEqual([{ title: "only", pages: ["c", "d"] }]);
  });

  it("drops a chapter pointing past the end, and none at all is none", () => {
    expect(
      chaptersFromStash([{ title: "gone", image_index: 99 }], ["1", "2", "3"])
    ).toStrictEqual([]);
    expect(chaptersFromStash(null, ["1"])).toStrictEqual([]);
  });

  it("keeps one chapter for a duplicated start position", () => {
    expect(
      chaptersFromStash(
        [
          { title: "first", image_index: 1 },
          { title: "second", image_index: 1 },
        ],
        ["a", "b"]
      )
    ).toStrictEqual([{ title: "first", pages: ["a", "b"] }]);
  });
});

describe("chapters that cannot be placed", () => {
  it("drops empty and unknown chapters from the base and placed lists", () => {
    const pages = pagesOf("a", "b");
    expect(
      placeChapterList(
        [
          { title: "empty", pages: [] },
          { title: "elsewhere", pages: ["z"] },
          { title: "here", pages: ["b"] },
        ],
        pages
      ).baseChapters
    ).toStrictEqual([{ title: "here", pages: ["b"] }]);
  });
});

describe("where a chapter falls on screen", () => {
  const pages = pagesOf("701", "702", "703", "704", "705", "706", "707", "708");
  const placed = placeChapters(
    [
      // Written out of order on purpose: the array is a set.
      { title: "開幕", pages: ["704", "702"] },
      { title: "中盤", pages: ["708", "705", "706"] },
      { title: "not here", pages: ["999"] },
      { title: "empty", pages: [] },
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
          { title: "後", pages: ["705"] },
          { title: "前", pages: ["701"] },
        ],
        pages
      ).map((c) => c.title),
      "the list's own order does not decide — the screen does"
    ).toStrictEqual(["前", "後"]);
  });

  it("keeps the images it was given, and runs to its own last page", () => {
    expect(placed[0].pages).toStrictEqual(["704", "702"]);
    expect(placed.map((c) => [c.at, c.to])).toStrictEqual([
      [1, 3],
      [4, 7],
    ]);
  });
});

describe("writing a list", () => {
  const list = [
    { title: "開幕", pages: ["f1", "f2"] },
    { title: "中盤", pages: ["f3", "f4"] },
  ];

  it("writes v1 with canonical files and derived images", () => {
    expect(serializeChapters(list, PAGES)).toBe(
      '{"v":1,"chapters":[{"title":"開幕","files":["f1","f2"],' +
        '"images":["901","902"]},{"title":"中盤","files":["f3","f4"],' +
        '"images":["901","903"]}]}'
    );
  });

  it("round-trips, and is a fixed point", () => {
    const parsed = readChapters(serializeChapters(list, PAGES), PAGES, true);
    expect(parsed).toStrictEqual(list);
    expect(
      serializeChapters(parsed!, PAGES),
      "a second edit of the same gallery is a no-op rather than a rewrite"
    ).toBe(serializeChapters(list, PAGES));
  });

  it("writes a cleared list as a list, not as nothing", () => {
    expect(serializeChapters([], PAGES)).toBe('{"v":1,"chapters":[]}');
  });
});

describe("editing a list, as arithmetic", () => {
  // Everything the chapter form does is one of these: a page id and the order
  // the pages are in, never an index into a list — the tab reads path order and
  // the lightbox reads whatever the reader sorted by.
  const order = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
  const list = () => [
    { title: "A", pages: ["1", "2", "3"] },
    { title: "B", pages: ["4", "5", "6"] },
    { title: "C", pages: ["7", "8", "9", "10"] },
  ];
  const gapped = [
    { title: "A", pages: ["1", "2", "3"] },
    { title: "C", pages: ["7", "8", "9", "10"] },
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
        [{ title: "odd", pages: ["1", "3", "4"] }],
        order,
        "1",
        "x"
      ),
      "renaming is not a reason to re-cut a chapter"
    ).toStrictEqual([{ title: "x", pages: ["1", "3", "4"] }]);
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

  it("keeps pages outside the order when moving a start", () => {
    const order5 = ["1", "2", "3", "4", "5"];
    const listWithStale = [
      { title: "A", pages: ["1", "2", "stale-a"] },
      { title: "B", pages: ["4", "5", "stale-b"] },
    ];
    expect(moveChapterStart(listWithStale, order5, "1", "3")).toStrictEqual([
      { title: "A", pages: ["3", "stale-a"] },
      { title: "B", pages: ["4", "5", "stale-b"] },
    ]);
  });

  it("removes the chapter beginning at a page and releases its pages", () => {
    const removed = removeChapterStartingAt(list(), order, "4");
    expect(
      shape(removed),
      "deleting a chapter is not moving a boundary"
    ).toStrictEqual(["A:1,2,3", "C:7,8,9,10"]);
    expect(
      removeChapterStartingAt(list(), order, "5"),
      "a page no chapter begins at is not a chapter to delete, though B holds it"
    ).toBeNull();
    expect(removeChapterStartingAt(list(), order, "99")).toBeNull();
  });

  it("never throws away a chapter it was not asked to", () => {
    const stranded = [
      { title: "here", pages: ["1", "2"] },
      { title: "gone", pages: ["901", "902"] },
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

  it("edits several chapters in one atomic save", () => {
    expect(
      shape(
        editChaptersAt(list(), order, [
          { fromPageId: "1", startPageId: "1", title: "A2" },
          { fromPageId: "7", startPageId: "7", title: "C2" },
          { fromPageId: null, startPageId: "5", title: "new" },
        ])
      ),
      "renames, a deletion and an added chapter keep the surviving page sets"
    ).toStrictEqual(["A2:1,2,3", "new:5,6", "C2:7,8,9,10"]);

    expect(
      shape(
        editChaptersAt(list(), order, [
          { fromPageId: "1", startPageId: "4", title: "A" },
          { fromPageId: "4", startPageId: "1", title: "B" },
          { fromPageId: "7", startPageId: "7", title: "C" },
        ])
      ),
      "two starts can be swapped"
    ).toStrictEqual(["B:1,2,3", "A:4,5,6", "C:7,8,9,10"]);

    expect(
      shape(
        editChaptersAt(list(), order, [
          { fromPageId: "1", startPageId: "3", title: "A2" },
          { fromPageId: "4", startPageId: "4", title: "B" },
          { fromPageId: "7", startPageId: "7", title: "C" },
          { fromPageId: null, startPageId: "1", title: "new" },
        ])
      ),
      "one moved start re-cuts all surviving chapters, then adds the new one"
    ).toStrictEqual(["new:1,2", "A2:3", "B:4,5,6", "C:7,8,9,10"]);
  });

  it("rejects a bulk edit with an invalid start or chapter identity", () => {
    expect(
      editChaptersAt(list(), order, [
        { fromPageId: "1", startPageId: "1", title: "A" },
        { fromPageId: "4", startPageId: "1", title: "B" },
      ])
    ).toBeNull();
    expect(
      editChaptersAt(list(), order, [
        { fromPageId: "1", startPageId: "99", title: "A" },
      ])
    ).toBeNull();
    expect(
      editChaptersAt(list(), order, [
        { fromPageId: "2", startPageId: "2", title: "not a start" },
      ])
    ).toBeNull();
    expect(
      editChaptersAt(list(), order, [
        { fromPageId: "1", startPageId: "1", title: "A" },
        { fromPageId: "1", startPageId: "4", title: "again" },
      ])
    ).toBeNull();
  });

  it("clears the chapter list when every existing chapter is omitted", () => {
    expect(editChaptersAt(list(), order, [])).toStrictEqual([]);
  });
});

describe("a pasted list", () => {
  const titlesOf = (text: string) =>
    parseChapterLines(text).map((row) => row.title);

  it("takes decoration off and keeps content", () => {
    expect(
      titlesOf(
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
      titlesOf(
        "■肛福家族 全3話\n■エピローグ（描き下ろし）\nはだかぐらし(全7話)"
      )
    ).toStrictEqual([
      "肛福家族 全3話",
      "エピローグ（描き下ろし）",
      "はだかぐらし(全7話)",
    ]);
    expect(
      titlesOf("『題名』\n【「入れ子」】\n[かっこ]\n（まる）")
    ).toStrictEqual(["題名", "入れ子", "かっこ", "まる"]);
    expect(titlesOf("  \n\n【】\n・ \n題名\n")).toStrictEqual(["題名"]);
    expect(titlesOf("")).toStrictEqual([]);
    expect(
      titlesOf(
        "(C104新刊)付き 前後編\n(A) 作品 (B)\n[Circle] Title [Edition]\n(A (B)"
      ),
      "nor does it touch brackets that are not one wrapping pair"
    ).toStrictEqual([
      "(C104新刊)付き 前後編",
      "(A) 作品 (B)",
      "[Circle] Title [Edition]",
      "(A (B)",
    ]);
    expect(titlesOf("((入れ子))")).toStrictEqual(["入れ子"]);
  });

  it("keeps raw line indices across blank lines", () => {
    expect(parseChapterLines("A\n\n  B\n")).toStrictEqual([
      { line: 0, title: "A" },
      { line: 2, title: "B" },
    ]);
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

describe("the field's canonical and legacy identities", () => {
  // New v1 stores canonical page ids in `files` and a derived `images` snapshot.
  // The same image can appear in two chapters by occurrence. Legacy image-only
  // rows are read by converting each image to its first occurrence.
  const legacyV1 = JSON.stringify({
    v: 1,
    chapters: [{ title: "a", images: ["901", "903"] }],
  });

  it("reads legacy image-only rows into file ids when pages are files", () => {
    expect(
      readChapters(legacyV1, PAGES, true),
      "each image becomes its first occurrence"
    ).toStrictEqual([{ title: "a", pages: ["f1", "f4"] }]);
    expect(
      readChapters(legacyV1, PAGES, false),
      "and is untouched on image pages"
    ).toStrictEqual([{ title: "a", pages: ["901", "903"] }]);
  });

  it("writes new v1 with both identities regardless of page kind", () => {
    const value = serializeChapters(
      [{ title: "b", pages: ["f3", "f4"] }],
      PAGES
    );
    expect(value).toBe(
      '{"v":1,"chapters":[{"title":"b","files":["f3","f4"],' +
        '"images":["901","903"]}]}'
    );
    expect(
      readChapters(value, PAGES, true),
      "the files are the membership"
    ).toStrictEqual([{ title: "b", pages: ["f3", "f4"] }]);
  });

  it("lets different occurrences of one image belong to different chapters", () => {
    const value = serializeChapters(
      [
        { title: "A", pages: ["f1"] },
        { title: "B", pages: ["f3"] },
      ],
      PAGES
    );
    expect(value).toBe(
      '{"v":1,"chapters":[{"title":"A","files":["f1"],"images":["901"]},' +
        '{"title":"B","files":["f3"],"images":["901"]}]}'
    );
    expect(readChapters(value, PAGES, true)).toStrictEqual([
      { title: "A", pages: ["f1"] },
      { title: "B", pages: ["f3"] },
    ]);
  });

  it("derives images from files, ignoring unknown page ids", () => {
    expect(
      serializeChapters([{ title: "x", pages: ["f1", "missing", "f3"] }], PAGES)
    ).toBe(
      '{"v":1,"chapters":[{"title":"x","files":["f1","missing","f3"],' +
        '"images":["901"]}]}'
    );
  });

  it("reads a pre-release v2 row without files as legacy images", () => {
    const value = JSON.stringify({
      v: 2,
      chapters: [{ title: "old", images: ["901"] }],
    });
    expect(readChapters(value, PAGES, true)).toStrictEqual([
      { title: "old", pages: ["f1"] },
    ]);
  });
});
