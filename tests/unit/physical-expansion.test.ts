// @vitest-environment jsdom
/**
 * Reading a gallery by the files it actually contains: what one physical page
 * holds, what the grid caches, and what Stash's own mutation invalidates.
 *
 * Ported from the expansion and cache blocks of `tests/sections/10-physical-grid.js`.
 * The expansion is pure — a list's props and a gallery's files in, one page out —
 * which is why it is driven directly here rather than through a render. The memo
 * that wraps it is not pure at all, so it is driven through a render: its
 * dependencies are the filter's values, and a missing one is a list frozen at the
 * state it first saw.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, client, patches, queries } from "./fakes/plugin-api";
import { resetClient, storeOf } from "./fakes/store";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import * as React from "react";
import {
  expandPhysicalPage,
  forgetPhysicalGrids,
  physicalPaginationTotal,
  primePhysicalGrid,
  registerPhysicalPagePatches,
  rememberPhysicalGrid,
} from "../../src/features/physical/physical-grid";
import { forgetsGridAfter } from "../../src/core/store";
import { changesGalleryImages } from "../../src/core/client";
import { MANGA_FIELD_NAME } from "../../src/core/fields";
import { settings } from "../../src/core/settings";
import {
  type GalleryFileList,
  fetchGalleryFileCount,
  fetchGalleryFilesForGallery,
  fetchGalleryScope,
  GALLERY_FILES_QUERY_TEXT,
  GALLERY_FILES_WITH_IMAGES_QUERY_TEXT,
  GALLERY_FILE_COUNT_QUERY_TEXT,
  GALLERY_SCOPE_QUERY_TEXT,
} from "../../src/core/gallery-files";

/** The image object every occurrence carries, with the fields the grid reads */
const physicalImage = (imageId: string) => ({
  id: imageId,
  title: "Image " + imageId,
  paths: {
    image: "/image/" + imageId + "/image",
    thumbnail: "/thumb/" + imageId,
    preview: "/preview/" + imageId,
  },
  tags: [{ id: "t1" }],
  performers: [{ id: "p1" }],
  galleries: [{ id: "801" }],
  studio: { id: "s1" },
  organized: false,
  o_counter: 2,
});

const file = (
  fileId: string,
  imageId: string,
  path: string
): GalleryFileList["files"][number] => ({
  fileId,
  imageId,
  path,
  basename: path.split("/").pop() || path,
  width: 1000,
  height: 1500,
  title: "Image " + imageId,
  imageUrl: "/image/" + imageId + "/image",
  thumbnail: "/thumb/" + imageId,
  preview: "/preview/" + imageId,
  parentFolderId: null,
  zipFileId: "9001",
  image: physicalImage(imageId),
});

// 1001 occurs twice — the duplicate the mode exists for — and 1003 once.
const GRID: GalleryFileList = {
  total: 4,
  files: [
    file("p1", "1001", "/zip/001.jpg"),
    file("p2", "1002", "/zip/002.jpg"),
    file("p3", "1001", "/zip/003.jpg"),
    file("p4", "1003", "/zip/004.jpg"),
  ],
};

type ListProps = Parameters<typeof expandPhysicalPage>[0];

/**
 * One selection set, reused across renders.
 *
 * `props.selectedIds` is a dependency of the list's memo and React hands it a
 * set whose identity is stable while the selection is — a fresh one per render
 * would re-run the memo every time and hide a missing dependency. So the tests
 * reuse this one the same way the real list does.
 */
const SELECTED = new Set(["1001"]);

const listProps = (over: Partial<ListProps> = {}): ListProps => ({
  filter: {
    sortBy: "path",
    sortDirection: "ASC",
    currentPage: 1,
    itemsPerPage: 2,
    searchTerm: "",
    criteria: [],
  },
  // What Stash passes.
  pageCount: 2,
  selectedIds: SELECTED,
  images: [],
  onSelectChange: () => undefined,
  ...over,
});

const imageIds = (items?: unknown[]) =>
  (items || []).map((image) => (image as { id: string }).id);
const ids = (page: { images?: unknown[] } | null) => imageIds(page?.images);

beforeAll(() => {
  registerPhysicalPagePatches();
});

const MANGA = { [MANGA_FIELD_NAME]: "true" };

beforeEach(async () => {
  resetClient();
  cleanup();
  document.body.innerHTML = "";
  window.history.replaceState({}, "", "/galleries/801");
  settings.readerTakeover = "manga";
  settings.manageChapters = true;
  await storeOf([
    { id: "801", custom_fields: MANGA },
    { id: "802", custom_fields: MANGA },
    { id: "804", custom_fields: MANGA },
  ]);
});

describe("one physical page", () => {
  it("is one slice of the files, as occurrences with their own identity", () => {
    const page = expandPhysicalPage(listProps(), GRID);

    expect(page, "a path-ordered list is expanded").toBeTruthy();
    expect(
      ids(page),
      "the first page is the first two files, in path order, and the repeated image gets an id per occurrence"
    ).toStrictEqual(["1001::p1", "1002::p2"]);
    expect(
      page?.images[0].paths.image,
      "the card's URL carries the occurrence, so Stash's keys and the reader agree"
    ).toBe("/image/1001/image#p1");
    expect(
      page?.images[0].visual_files[0].path,
      "and the card's name is the occurrence's own file"
    ).toBe("/zip/001.jpg");
    expect(
      [...(page?.selectedIds || [])],
      "selecting the image selects its occurrence on this page"
    ).toStrictEqual(["1001", "1001::p1"]);
    expect(page?.total).toBe(4);
  });

  it("keeps selection mode on a page with no occurrence of the selected image", () => {
    const page = expandPhysicalPage(
      listProps({
        selectedIds: new Set(["1002"]),
        filter: {
          sortBy: "path",
          sortDirection: "ASC",
          currentPage: 2,
          itemsPerPage: 2,
        },
      }),
      GRID
    );
    expect(
      [...(page?.selectedIds || [])],
      "Stash's selected image id stays in the set, so selecting remains true"
    ).toStrictEqual(["1002"]);
  });

  it("uses live image metadata when the list has the image", () => {
    const live = {
      id: "1001",
      title: "Fresh title",
      paths: {
        image: "/fresh/1001",
        thumbnail: "/fresh/t",
        preview: "/fresh/p",
      },
      tags: [{ id: "fresh-tag" }],
      performers: [],
      galleries: [],
      studio: null,
      organized: true,
      o_counter: 7,
    };
    const page = expandPhysicalPage(
      listProps({ images: [live] as never }),
      GRID
    );

    expect(page?.images[0].title).toBe("Fresh title");
    expect(page?.images[0].o_counter).toBe(7);
    expect(page?.images[0].organized).toBe(true);
    expect(page?.images[0].tags).toStrictEqual([{ id: "fresh-tag" }]);
    expect(
      page?.images[1].title,
      "an image absent from the live list still uses the cached clone"
    ).toBe("Image 1002");
  });

  it("names each image on the page once for Stash's selection", () => {
    const first = expandPhysicalPage(listProps(), GRID);
    expect(imageIds(first?.realImages)).toStrictEqual(["1001", "1002"]);

    const second = expandPhysicalPage(
      listProps({
        filter: {
          sortBy: "path",
          sortDirection: "ASC",
          currentPage: 2,
          itemsPerPage: 2,
        },
      }),
      GRID
    );
    expect(imageIds(second?.realImages)).toStrictEqual(["1001", "1003"]);
  });

  it("chooses the image Stash knows when an occurrence is chosen", () => {
    let changed: unknown[] | null = null;
    const page = expandPhysicalPage(
      listProps({
        onSelectChange: (id, selected, shiftKey) => {
          changed = [id, selected, shiftKey];
        },
      }),
      GRID
    );

    page?.onSelectChange?.("1001::p3", true, false);
    expect(changed).toStrictEqual(["1001", true, false]);
  });

  it("clamps a page past the files to the last page that exists", () => {
    const short: GalleryFileList = { total: 2, files: GRID.files.slice(0, 2) };
    const past = expandPhysicalPage(
      listProps({
        pageCount: 2,
        filter: {
          sortBy: "path",
          sortDirection: "ASC",
          currentPage: 2,
          itemsPerPage: 2,
        },
      }),
      short
    );

    expect(past?.pages, "the page count the files can fill").toBe(1);
    expect(
      ids(past),
      "the requested past-the-end page clamped to the one that is there"
    ).toStrictEqual(["1001::p1", "1002::p2"]);
  });

  it("keeps a page size of one, with the remainder on the last page", () => {
    const filter = {
      sortBy: "path",
      sortDirection: "ASC",
      currentPage: 1,
      itemsPerPage: 1,
    };
    const first = expandPhysicalPage(listProps({ filter, pageCount: 3 }), GRID);

    expect(first?.perPage).toBe(1);
    expect(
      ids(first),
      "one file on the first page, not all four"
    ).toStrictEqual(["1001::p1"]);
    expect(first?.pages, "Stash's three pages").toBe(3);

    const last = expandPhysicalPage(
      listProps({
        filter: { ...filter, currentPage: 3, searchTerm: "", criteria: [] },
        pageCount: 3,
      }),
      GRID
    );
    expect(ids(last), "the last page takes the remainder").toStrictEqual([
      "1001::p3",
      "1003::p4",
    ]);
  });
});

describe("when the list is left alone", () => {
  it("is Stash's own list when a search or a criterion filtered it", () => {
    const search = expandPhysicalPage(
      listProps({
        filter: {
          sortBy: "path",
          sortDirection: "ASC",
          currentPage: 1,
          itemsPerPage: 2,
          searchTerm: "RJ01133881_003",
        },
      }),
      GRID
    );
    expect(
      search,
      "a search is Stash's own list — expanding it would show files it excluded"
    ).toBeNull();

    const filtered = expandPhysicalPage(
      listProps({
        filter: {
          sortBy: "path",
          sortDirection: "ASC",
          currentPage: 1,
          itemsPerPage: 2,
          criteria: [{ type: "tags" }],
        },
      }),
      GRID
    );
    expect(filtered, "…and so is any criterion").toBeNull();
  });

  it("is Stash's own list for any order but path ascending", () => {
    expect(
      expandPhysicalPage(
        listProps({
          filter: {
            sortBy: "title",
            sortDirection: "ASC",
            currentPage: 1,
            itemsPerPage: 2,
          },
        }),
        GRID
      ),
      "a title sort has no physical positions to count"
    ).toBeNull();

    expect(
      expandPhysicalPage(
        listProps({
          filter: {
            sortBy: "path",
            sortDirection: "DESC",
            currentPage: 1,
            itemsPerPage: 2,
          },
        }),
        GRID
      ),
      "…nor does the same order read backwards"
    ).toBeNull();

    expect(
      expandPhysicalPage(listProps(), { files: [], total: 0 }),
      "and a gallery with no files keeps Stash's list"
    ).toBeNull();
  });
});

describe("the expansion's memo", () => {
  /** Renders the registered `ImageList` patch and records what it hands `next` */
  function renderList(props: ListProps) {
    const patch = patches.find(
      (entry) => entry.target === "ImageList" && entry.order === "instead"
    );
    expect(patch, "the list patch is registered").toBeTruthy();
    const handed: ListProps[] = [];

    const fn = patch?.fn as (
      p: ListProps,
      next: (p: ListProps) => null
    ) => React.ReactNode;
    function Host(current: ListProps) {
      return fn(current, (merged) => {
        handed.push(merged);
        return null;
      }) as React.ReactElement;
    }

    const view = render(React.createElement(Host, props));
    return {
      handed,
      last: () => handed[handed.length - 1] as { images?: unknown[] },
      rerender: (next: ListProps) =>
        view.rerender(React.createElement(Host, next)),
      unmount: () => view.unmount(),
    };
  }

  it("re-reads the filter it was given, so a search is honoured and a cleared one comes back", () => {
    const grid: GalleryFileList = { total: 4, files: GRID.files };
    primePhysicalGrid("801", grid);

    const list = renderList(listProps());
    expect(
      (list.last().images || []).length,
      "a path-ascending list is drawn expanded"
    ).toBe(2);

    list.rerender(
      listProps({
        filter: {
          sortBy: "path",
          sortDirection: "ASC",
          currentPage: 1,
          itemsPerPage: 2,
          searchTerm: "RJ01133881_003",
        },
      })
    );
    // A memo that omitted the search term would keep the expansion from before
    // the search — showing the files the search excluded.
    expect(
      list.last().images,
      "a searched list hands Stash's own images back"
    ).toStrictEqual([]);

    list.rerender(listProps());
    expect(
      (list.last().images || []).length,
      "and a cleared search is expanded again, not stuck at Stash's list"
    ).toBe(2);
  });

  it("gives Stash's selection the physical page's real image list", () => {
    primePhysicalGrid("801", { total: 4, files: GRID.files });
    const parentItems = [{ id: "999" }];
    const list = renderList(listProps({ images: parentItems as never }));

    expect(
      imageIds(parentItems),
      "Stash's selection can find every image the physical page shows"
    ).toStrictEqual(["1001", "1002"]);
    expect(
      parentItems.some((image) => image.id === "1001"),
      "the lookup useListSelect performs finds the occurrence's image"
    ).toBe(true);

    list.rerender(
      listProps({
        images: parentItems as never,
        filter: {
          ...(listProps().filter || {}),
          searchTerm: "filtered",
        },
      })
    );
    expect(
      imageIds(parentItems),
      "leaving physical view restores Stash's list without unmounting"
    ).toStrictEqual(["999"]);

    list.rerender(
      listProps({
        images: parentItems as never,
        filter: {
          ...(listProps().filter || {}),
          currentPage: 2,
        },
      })
    );
    expect(
      imageIds(parentItems),
      "another physical page gets its own images"
    ).toStrictEqual(["1001", "1003"]);

    list.unmount();
    expect(
      imageIds(parentItems),
      "the wrapped list gets its own list back"
    ).toStrictEqual(["999"]);
  });

  it("leaves the gallery's Add tab to Stash's candidate list", () => {
    window.history.replaceState({}, "", "/galleries/801/add");
    const candidates = [{ id: "candidate" }] as never;
    const list = renderList(listProps({ images: candidates }));

    expect(
      list.last().images,
      "the Add tab keeps its own candidates"
    ).toStrictEqual([{ id: "candidate" }]);
  });

  it("hides the physical button while the lightbox takeover is off", () => {
    document.body.innerHTML =
      '<div class="filtered-list-toolbar"><div class="zoom-slider-container"></div></div>';
    primePhysicalGrid("801", { total: 4, files: GRID.files });
    settings.readerTakeover = "off";
    renderList(listProps());
    expect(document.querySelector(".manga-tools-physical-button")).toBeNull();
  });

  it("hides the physical button while chapter management is off", () => {
    document.body.innerHTML =
      '<div class="filtered-list-toolbar"><div class="zoom-slider-container"></div></div>';
    primePhysicalGrid("801", { total: 4, files: GRID.files });
    settings.manageChapters = false;
    renderList(listProps());
    expect(document.querySelector(".manga-tools-physical-button")).toBeNull();
  });

  it("hides the physical button for an unmarked gallery in the all-galleries scope", async () => {
    settings.readerTakeover = "all";
    await storeOf([]);
    document.body.innerHTML =
      '<div class="filtered-list-toolbar"><div class="zoom-slider-container"></div></div>';
    primePhysicalGrid("801", { total: 4, files: GRID.files });
    const list = renderList(listProps());
    expect(document.querySelector(".manga-tools-physical-button")).toBeNull();
    expect(
      (list.last().images || []).length,
      "Stash's deduplicated list stays in place"
    ).toBe(0);
  });

  it("loads a gallery's files through the scope and files queries", async () => {
    window.history.replaceState({}, "", "/galleries/802");
    answers.physicalGallery = {
      id: "802",
      folderId: "0",
      zipId: "9001",
      files: [
        { fileId: "f2", imageId: "2001", path: "/zip/002.jpg" },
        { fileId: "f1", imageId: "2001", path: "/zip/001.jpg" },
      ],
    };
    answers.imageCards = {
      "2001": {
        id: "2001",
        title: "Fresh title",
        paths: {
          image: "/image/2001/image",
          thumbnail: "/thumb/2001",
          preview: "/preview/2001",
        },
        tags: [{ id: "t1" }],
        performers: [],
        galleries: [],
        studio: null,
        organized: false,
        o_counter: 0,
      },
    };
    const list = renderList(listProps({ pageCount: 1 }));

    await waitFor(() => {
      expect(ids(list.last())).toStrictEqual(["2001::f1", "2001::f2"]);
      expect(
        (list.last().images?.[0] as { title?: string } | undefined)?.title
      ).toBe("Fresh title");
    });
    const texts = queries.map((entry) => entry.text);
    expect(texts.join("\n")).toContain("MangaToolsGalleryScope");
    const filesQuery = queries.find((entry) =>
      entry.text.includes("MangaToolsGalleryFiles")
    );
    expect(
      filesQuery?.text,
      "the full list asks only for the light planning fields"
    ).not.toContain("tags {");
    const cardQuery = queries.find((entry) =>
      entry.text.includes("MangaToolsImageCards")
    );
    expect(
      cardQuery?.variables,
      "card metadata is fetched only for the current page's images"
    ).toStrictEqual({ ids: ["2001"] });
  });

  it("retries loading the files when the physical button is pressed after a failure", async () => {
    document.body.innerHTML =
      '<div class="filtered-list-toolbar"><div class="zoom-slider-container"></div></div>';
    window.history.replaceState({}, "", "/galleries/804");
    answers.physicalGallery = {
      id: "804",
      folderId: "0",
      zipId: "9001",
      files: [{ fileId: "f1", imageId: "3001", path: "/zip/001.jpg" }],
    };
    let failOnce = true;
    const original = client.query.bind(client);
    const spy = vi.spyOn(client, "query").mockImplementation((options) => {
      const text = String(options.query);
      if (
        failOnce &&
        (text.includes("MangaToolsGalleryScope") ||
          text.includes("MangaToolsGalleryFiles"))
      ) {
        failOnce = false;
        return Promise.reject(new Error("offline"));
      }
      return original(options);
    });
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    try {
      const list = renderList(listProps({ pageCount: 1 }));
      await waitFor(() => expect(failOnce).toBe(false));
      expect(
        ids(list.last()),
        "the failed load keeps Stash's list"
      ).not.toContain("3001::f1");

      fireEvent.click(
        document.querySelector(".manga-tools-physical-button") as HTMLElement
      );
      await waitFor(() => {
        expect(ids(list.last())).toStrictEqual(["3001::f1"]);
      });
    } finally {
      spy.mockRestore();
      error.mockRestore();
      forgetPhysicalGrids();
    }
  });

  it("forwards occurrence selection to the latest parent handler", () => {
    const grid: GalleryFileList = { total: 4, files: GRID.files };
    primePhysicalGrid("801", grid);
    const calls: unknown[][] = [];
    const list = renderList(
      listProps({
        onSelectChange: (id, selected, shiftKey) => {
          calls.push([id, selected, shiftKey]);
        },
      })
    );
    const handed = list.last() as {
      onSelectChange?: (id: string, chosen: boolean, shiftKey: boolean) => void;
    };
    handed.onSelectChange?.("1001::p3", true, false);
    expect(calls).toStrictEqual([["1001", true, false]]);
  });

  it("re-reads live image metadata when the list supplies new images", () => {
    const grid: GalleryFileList = { total: 4, files: GRID.files };
    primePhysicalGrid("801", grid);
    const live = (title: string) =>
      [{ id: "1001", title }] as unknown as ListProps["images"];

    const list = renderList(listProps({ images: live("Old title") }));
    expect(
      (list.last().images?.[0] as { title?: string } | undefined)?.title
    ).toBe("Old title");

    list.rerender(listProps({ images: live("New title") }));
    expect(
      (list.last().images?.[0] as { title?: string } | undefined)?.title
    ).toBe("New title");
  });
});

describe("the pagination total", () => {
  it("matches Stash's page count to what the physical pages fill", () => {
    expect(
      physicalPaginationTotal(6, 2, 2),
      "three Stash pages shrink to the one the files fill"
    ).toBe(2);
    expect(
      physicalPaginationTotal(6, 2, 4),
      "more files than Stash pages keep Stash's count"
    ).toBe(4);
    expect(physicalPaginationTotal(4, 2, 4)).toBe(4);
  });
});

describe("the Pagination patch", () => {
  it("uses the physical plan's page count for Stash's outer pagination", async () => {
    primePhysicalGrid("801", { total: 2, files: GRID.files.slice(0, 2) });
    const listPatch = patches.find(
      (entry) => entry.target === "ImageList" && entry.order === "instead"
    );
    expect(listPatch, "the list patch is registered").toBeTruthy();
    const listFn = listPatch?.fn as (
      p: ListProps,
      next: (p: ListProps) => null
    ) => React.ReactNode;
    function ListHost() {
      return listFn(listProps(), () => null) as React.ReactElement;
    }
    render(React.createElement(ListHost));

    const patch = patches.find(
      (entry) => entry.target === "Pagination" && entry.order === "instead"
    );
    expect(patch, "the pagination patch is registered").toBeTruthy();
    const handed: { totalItems?: number }[] = [];
    const fn = patch?.fn as (
      p: { itemsPerPage: number; totalItems: number },
      next: (p: { itemsPerPage: number; totalItems: number }) => null
    ) => React.ReactNode;
    function Host(props: { itemsPerPage: number; totalItems: number }) {
      return fn(props, (merged) => {
        handed.push(merged);
        return null;
      }) as React.ReactElement;
    }

    render(React.createElement(Host, { itemsPerPage: 2, totalItems: 6 }));
    await waitFor(() => {
      expect(
        handed[handed.length - 1]?.totalItems,
        "three Stash pages shrink to the one page the files fill"
      ).toBe(2);
    });
  });
});

describe("the ImageCard patch", () => {
  it("puts the real image id back and keeps every argument", () => {
    const patch = patches.find(
      (entry) => entry.target === "ImageCard" && entry.order === "before"
    );
    expect(patch, "a before-patch on ImageCard").toBeTruthy();
    const fn = patch?.fn as (...args: unknown[]) => unknown[];
    const props = { image: { id: "1001::p1" }, title: "keep me" };
    const context = { legacy: true };
    const extra = "third";

    const result = fn(props, context, extra);
    expect(result).toHaveLength(3);
    expect(result[0]).toStrictEqual({
      image: { id: "1001" },
      title: "keep me",
    });
    expect(result[1]).toBe(context);
    expect(result[2]).toBe(extra);

    const plain = { image: { id: "1001" } };
    const untouched = fn(plain, context);
    expect(untouched[0]).toBe(plain);
    expect(untouched[1]).toBe(context);
    expect(
      fn(undefined, context),
      "a missing props passes through"
    ).toStrictEqual([undefined, context]);
  });
});

describe("the file cache", () => {
  it("does not keep every gallery", () => {
    const cache = new Map<string, GalleryFileList>();
    for (let i = 0; i < 10; i++) {
      rememberPhysicalGrid(cache, "g" + i, { files: [], total: 0 });
    }

    expect(cache.size, "the grid cache is capped like the reader's").toBe(8);
    expect(cache.has("g0"), "the oldest insertions go").toBe(false);
    expect(cache.has("g1")).toBe(false);
    expect(cache.has("g9"), "the newest stays").toBe(true);
  });
});

describe("the physical queries", () => {
  it("name what a real Stash accepts", () => {
    // Both fakes answer whatever they are asked: a renamed argument or a
    // misspelt field passes every other test and fails only in a browser, where
    // the grid silently keeps the deduplicated list.
    expect(
      /query MangaToolsGalleryScope\(\$id: ID!\)/.test(
        GALLERY_SCOPE_QUERY_TEXT
      ) &&
        GALLERY_SCOPE_QUERY_TEXT.includes("folder {") &&
        GALLERY_SCOPE_QUERY_TEXT.includes("files {"),
      "the scope query asks the gallery for its folder and its files"
    ).toBe(true);

    expect(
      GALLERY_FILES_WITH_IMAGES_QUERY_TEXT.includes(
        "image_filter: { galleries: { value: [$galleryId], modifier: INCLUDES } }"
      ),
      "the grid's files query filters by gallery with Stash's own argument name"
    ).toBe(true);
    expect(
      GALLERY_FILES_WITH_IMAGES_QUERY_TEXT.includes("visual_files {") &&
        GALLERY_FILES_WITH_IMAGES_QUERY_TEXT.includes("... on ImageFile {") &&
        GALLERY_FILES_WITH_IMAGES_QUERY_TEXT.includes("parent_folder {") &&
        GALLERY_FILES_WITH_IMAGES_QUERY_TEXT.includes("zip_file {"),
      "…and reaches each image's occurrences through `visual_files`"
    ).toBe(true);

    expect(
      GALLERY_FILES_QUERY_TEXT.includes("title") &&
        GALLERY_FILES_QUERY_TEXT.includes("paths {") &&
        GALLERY_FILES_QUERY_TEXT.includes("... on VideoFile {"),
      "the reader's lighter query keeps the name, the URL and both file kinds"
    ).toBe(true);

    expect(
      GALLERY_FILE_COUNT_QUERY_TEXT.includes(
        "findFiles(file_filter: $fileFilter"
      ) && GALLERY_FILE_COUNT_QUERY_TEXT.includes("count"),
      "the count query names Stash's file filter and asks only for the count"
    ).toBe(true);
  });

  it("starts the gallery scope and file queries together", async () => {
    answers.physicalGallery = {
      id: "803",
      folderId: "0",
      zipId: "9001",
      files: [{ fileId: "f1", imageId: "2001", path: "/zip/001.jpg" }],
    };
    const pending: Array<{ name: string; answer: () => void }> = [];
    const original = client.query.bind(client);
    const spy = vi.spyOn(client, "query").mockImplementation((options) => {
      const text = String(options.query);
      if (
        text.includes("MangaToolsGalleryScope") ||
        text.includes("MangaToolsGalleryFiles")
      ) {
        const request = original(options);
        return new Promise((resolve, reject) => {
          const match = /query\s+(\w+)/.exec(text);
          pending.push({
            name: match?.[1] || "",
            answer: () => request.then(resolve, reject),
          });
        });
      }
      return original(options);
    });
    try {
      const loading = fetchGalleryFilesForGallery(
        "803",
        fetchGalleryScope("803"),
        true
      );
      expect(
        pending.map((entry) => entry.name),
        "both independent queries are in flight before either answers"
      ).toStrictEqual(["MangaToolsGalleryScope", "MangaToolsGalleryFiles"]);

      for (const entry of pending) entry.answer();
      const list = await loading;
      expect(list.files.map((entry) => entry.fileId)).toStrictEqual(["f1"]);
    } finally {
      spy.mockRestore();
    }
  });

  it("counts only the gallery's image files, matching the list query", async () => {
    await fetchGalleryFileCount("801", { folderId: null, zipFileId: "9001" });
    await fetchGalleryFileCount("801", { folderId: "55", zipFileId: null });

    const filters = queries
      .filter((entry) => entry.text.includes("MangaToolsGalleryFileCount"))
      .map(
        (entry) =>
          (entry.variables as { fileFilter: Record<string, unknown> })
            .fileFilter
      );
    expect(
      filters,
      "the count is scoped by folder or zip and limited to images in the gallery"
    ).toStrictEqual([
      {
        zip_file: { value: ["9001"], modifier: "INCLUDES" },
        images_filter: {
          galleries: { value: ["801"], modifier: "INCLUDES" },
        },
      },
      {
        parent_folder: { value: ["55"], modifier: "INCLUDES" },
        images_filter: {
          galleries: { value: ["801"], modifier: "INCLUDES" },
        },
      },
    ]);
  });
});

describe("grid invalidation", () => {
  it("invalidates the cached file lists after membership or metadata changes", () => {
    for (const name of [
      "ImageDestroy",
      "ImagesDestroy",
      "ImageUpdate",
      "ImagesUpdate",
      "BulkImageUpdate",
      "AddGalleryImages",
      "RemoveGalleryImages",
      "DeleteFiles",
    ]) {
      expect(forgetsGridAfter(name), name).toBe(true);
    }
    expect(
      forgetsGridAfter("GalleryUpdate"),
      "a gallery save does not change membership"
    ).toBe(false);
    expect(forgetsGridAfter("TagUpdate"), "nor does a tag edit").toBe(false);
    expect(changesGalleryImages("AddGalleryImages")).toBe(true);
    expect(changesGalleryImages("RemoveGalleryImages")).toBe(true);
    expect(changesGalleryImages("ImageDestroy")).toBe(true);
    expect(
      changesGalleryImages("ImageUpdate", { id: "1", title: "new" }),
      "a metadata edit does not change membership"
    ).toBe(false);
    expect(
      changesGalleryImages("ImageUpdate", { id: "1", gallery_ids: ["2"] }),
      "assigning an image to galleries does"
    ).toBe(true);
    expect(
      changesGalleryImages("BulkImageUpdate", {
        ids: ["1"],
        gallery_ids: { mode: "ADD", ids: ["2"] },
      })
    ).toBe(true);
    expect(changesGalleryImages("BulkImageUpdate", { rating100: 50 })).toBe(
      false
    );
    expect(changesGalleryImages("GalleryUpdate")).toBe(false);
  });
});
