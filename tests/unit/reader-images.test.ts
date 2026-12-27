// @vitest-environment jsdom
/**
 * Standalone image lightboxes and paged gallery loading.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, queries } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import {
  drawn,
  holdGallery,
  layOut,
  press,
  settle,
  startReader,
} from "../support/reader";
import { filterModel } from "../support/filter-model";
import { settings } from "../../src/core/settings";
import {
  columnZoom,
  setColumnZoom,
} from "../../src/features/lightbox/layout/scroll";
import { CLASS_LOADING } from "../../src/features/lightbox/loading";

const pageQueries = () =>
  queries.filter((query) => query.text.includes("MangaReaderGalleryPage"));

const pageFilterValues = (field: "page" | "per_page") =>
  pageQueries().map(
    (query) =>
      (query.variables as { filter?: Record<string, number> } | undefined)
        ?.filter?.[field] ?? 0
  );

const pageNumbers = () => pageFilterValues("page");

const mouse = (type: string, clientX: number, clientY = 0) =>
  new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX,
    clientY,
  });

function standaloneOptions(currentPage = 1, itemsPerPage = 2, totalCount = 4) {
  const all = Array.from({ length: totalCount }, (_, index) => ({
    id: String(index + 1),
  }));
  const start = (currentPage - 1) * itemsPerPage;
  const images = all.slice(start, start + itemsPerPage);
  const filter = {
    currentPage,
    itemsPerPage,
    sortBy: "path",
    sortDirection: "ASC",
  };
  return {
    ids: images.map((image) => image.id),
    path: "/images",
    counterText: `${start + 1} / ${totalCount}`,
    imageListPages: all,
    standalone: {
      images,
      filter: filterModel(filter),
      effectiveFilter: filterModel({ ...filter, galleryId: "" }),
      currentPage,
      itemsPerPage,
      totalCount,
    },
  };
}

beforeEach(() => {
  resetClient();
  settings.readerTakeover = "manga";
  settings.galleryLoading = "all";
});

describe("standalone image lightboxes", () => {
  it("take over from the images page only when everything is selected", async () => {
    settings.readerTakeover = "all";
    const all = await startReader(standaloneOptions());
    expect(all.box.lightbox.classList.contains("manga-reader-active")).toBe(
      false
    );

    settings.readerTakeover = "everything";
    const everything = await startReader(standaloneOptions());
    expect(
      everything.box.lightbox.classList.contains("manga-reader-active")
    ).toBe(true);
    expect(drawn()).toStrictEqual(["/image/1/image"]);
    expect(pageQueries().length, "the first page came from the list").toBe(0);
  });

  it("loads the next page chunk when the current chunk reaches its end", async () => {
    settings.readerTakeover = "everything";
    const world = await startReader(standaloneOptions());
    expect(drawn()).toStrictEqual(["/image/1/image"]);
    expect(pageQueries().length, "the first page is already loaded").toBe(0);

    press("ArrowRight");
    await settle(400);
    expect(pageQueries().length).toBe(1);
    expect(pageQueries()[0].variables).toMatchObject({
      filter: { page: 2, per_page: 2 },
    });
    expect(
      world.box.lightbox.querySelector(".manga-reader-counter")?.textContent
    ).toBe("2 / 4");
    press("ArrowRight");
    await settle(400);
    expect(pageQueries().length, "the next chunk is already in hand").toBe(1);
    expect(drawn()).toStrictEqual(["/image/3/image"]);
    expect(
      world.box.lightbox.querySelector(".manga-reader-counter")?.textContent
    ).toBe("3 / 4");
  });

  it("opens a later page with its global position and loads the previous chunk", async () => {
    settings.readerTakeover = "everything";
    const world = await startReader(standaloneOptions(2));
    expect(
      world.box.lightbox.querySelector(".manga-reader-counter")?.textContent
    ).toBe("3 / 4");
    expect(drawn()).toStrictEqual(["/image/3/image"]);
    await settle(60);
    expect(pageQueries()[0]?.variables).toMatchObject({
      filter: { page: 1, per_page: 2 },
    });

    press("ArrowLeft");
    await settle(400);
    expect(drawn()).toStrictEqual(["/image/2/image"]);
    expect(
      world.box.lightbox.querySelector(".manga-reader-counter")?.textContent
    ).toBe("2 / 4");
  });

  it("loads page chunks while scrolling", async () => {
    settings.readerTakeover = "everything";
    await startReader({ ...standaloneOptions(), mode: "scroll" });
    expect(document.querySelectorAll(".manga-reader-scroll-page").length).toBe(
      2
    );
    expect(pageQueries().length).toBe(0);

    press("ArrowRight");
    await settle(100);
    expect(pageQueries().length).toBe(1);
    expect(document.querySelectorAll(".manga-reader-scroll-page").length).toBe(
      4
    );
  });

  it("covers the column with a data-level spinner while a chunk is pending", async () => {
    settings.readerTakeover = "everything";
    const release = holdGallery();
    const world = await startReader({
      ...standaloneOptions(1, 2, 4),
      mode: "scroll",
    });
    await settle();
    expect(document.querySelectorAll(".manga-reader-scroll-page").length).toBe(
      2
    );

    press("ArrowRight");
    await settle(100);
    expect(pageQueries().length, "the next chunk prefetches").toBe(1);
    expect(world.box.lightbox.querySelector("." + CLASS_LOADING)).toBeNull();

    press("ArrowRight");
    await settle(60);
    expect(
      world.box.lightbox.querySelector("." + CLASS_LOADING),
      "a data-level spinner covers the old column"
    ).not.toBeNull();
    expect(document.querySelectorAll(".manga-reader-scroll-page").length).toBe(
      2
    );

    release();
    await settle(150);
    expect(world.box.lightbox.querySelector("." + CLASS_LOADING)).toBeNull();
    expect(document.querySelectorAll(".manga-reader-scroll-page").length).toBe(
      4
    );
  });

  it("defers a far progress-bar drag in scroll mode to one chunk fetch", async () => {
    settings.readerTakeover = "everything";
    const world = await startReader({
      ...standaloneOptions(1, 2, 200),
      mode: "scroll",
    });
    await settle();

    const track = world.box.lightbox.querySelector(
      ".manga-reader-progress-track"
    ) as HTMLElement;
    const thumb = world.box.lightbox.querySelector(
      ".manga-reader-progress-thumb"
    ) as HTMLElement;
    layOut(track, { left: 0, top: 0, width: 16, height: 800 });

    track.dispatchEvent(mouse("mousedown", 0, 0));
    for (let y = 20; y <= 400; y += 20) {
      document.dispatchEvent(mouse("mousemove", 0, y));
    }
    document.dispatchEvent(mouse("mouseup", 0, 400));

    expect(pageNumbers(), "the drag itself fetches no chunks").toStrictEqual(
      []
    );
    await settle(60);
    expect(pageNumbers(), "the release seeks after its debounce").toStrictEqual(
      []
    );
    expect(
      Number.parseFloat(thumb.style.top),
      "the handle stays on the released page"
    ).toBeCloseTo(50.251, 2);

    await settle(140);
    expect(
      pageNumbers().slice(0, 1),
      "only the release target is fetched"
    ).toStrictEqual([51]);
    expect(pageNumbers().length, "and the previous chunk prefetches").toBe(2);
    expect(
      world.box.lightbox.querySelector(".manga-reader-counter")?.textContent
    ).toBe("101 / 200");
    expect(drawn()).toContain("/image/101/image");
  });

  it("holds the handle on a single-page target while its chunk loads", async () => {
    settings.readerTakeover = "everything";
    const release = holdGallery();
    const world = await startReader(standaloneOptions(1, 2, 200));
    await settle();

    const track = world.box.lightbox.querySelector(
      ".manga-reader-progress-track"
    ) as HTMLElement;
    const thumb = world.box.lightbox.querySelector(
      ".manga-reader-progress-thumb"
    ) as HTMLElement;
    layOut(track, { left: 0, top: 0, width: 800, height: 16 });

    track.dispatchEvent(mouse("mousedown", 10));
    for (let x = 20; x <= 400; x += 20) {
      document.dispatchEvent(mouse("mousemove", x));
    }
    document.dispatchEvent(mouse("mouseup", 400));

    expect(pageQueries(), "the drag itself fetches no chunks").toStrictEqual(
      []
    );
    expect(
      Number.parseFloat(thumb.style.left),
      "the handle snaps to the released page instead of bouncing back"
    ).toBeCloseTo(50.251, 2);

    await settle(60);
    expect(pageQueries(), "the release seeks after its debounce").toStrictEqual(
      []
    );
    expect(Number.parseFloat(thumb.style.left)).toBeCloseTo(50.251, 2);

    await settle(100);
    expect(pageQueries().length).toBe(1);
    expect(Number.parseFloat(thumb.style.left)).toBeCloseTo(50.251, 2);

    release();
    await settle(150);
    expect(drawn()).toContain("/image/101/image");
    expect(
      world.box.lightbox.querySelector(".manga-reader-counter")?.textContent
    ).toBe("101 / 200");
    expect(Number.parseFloat(thumb.style.left)).toBeCloseTo(50.251, 2);
  });

  it("returns to a loaded page while a far chunk is still loading", async () => {
    settings.readerTakeover = "everything";
    const release = holdGallery();
    const world = await startReader(standaloneOptions(1, 2, 200));
    await settle();

    const track = world.box.lightbox.querySelector(
      ".manga-reader-progress-track"
    ) as HTMLElement;
    layOut(track, { left: 0, top: 0, width: 800, height: 16 });

    track.dispatchEvent(mouse("mousedown", 400));
    document.dispatchEvent(mouse("mouseup", 400));
    await settle(160);
    expect(pageNumbers()).toStrictEqual([51]);
    expect(
      world.box.lightbox.querySelector("." + CLASS_LOADING),
      "the far chunk is still loading, so the overlay covers the display"
    ).not.toBeNull();

    track.dispatchEvent(mouse("mousedown", 0));
    document.dispatchEvent(mouse("mouseup", 0));
    expect(drawn()).toStrictEqual(["/image/1/image"]);
    expect(
      world.box.lightbox.querySelector("." + CLASS_LOADING),
      "returning to the drawn page takes the overlay down"
    ).toBeNull();

    release();
    await settle(150);
    expect(pageNumbers(), "the far chunk is not fetched again").toStrictEqual([
      51,
    ]);
    expect(drawn()).toStrictEqual(["/image/1/image"]);
    expect(
      world.box.lightbox.querySelector(".manga-reader-counter")?.textContent
    ).toBe("1 / 200");
  });

  it("coalesces rapid releases to the last target", async () => {
    settings.readerTakeover = "everything";
    const world = await startReader(standaloneOptions(1, 2, 200));
    await settle();

    const track = world.box.lightbox.querySelector(
      ".manga-reader-progress-track"
    ) as HTMLElement;
    layOut(track, { left: 0, top: 0, width: 800, height: 16 });

    track.dispatchEvent(mouse("mousedown", 400));
    document.dispatchEvent(mouse("mouseup", 400));
    await settle(60);
    track.dispatchEvent(mouse("mousedown", 603));
    document.dispatchEvent(mouse("mouseup", 603));
    await settle(60);

    expect(
      pageNumbers(),
      "the second target waits for its debounce"
    ).toStrictEqual([]);
    await settle(180);
    expect(
      pageNumbers().slice(0, 1),
      "the first target was never fetched"
    ).toStrictEqual([76]);
    expect(
      world.box.lightbox.querySelector(".manga-reader-counter")?.textContent
    ).toBe("151 / 200");
    expect(drawn()).toContain("/image/151/image");
  });

  it("turns past the end of a loaded window in double mode", async () => {
    settings.readerTakeover = "everything";
    const world = await startReader({
      ...standaloneOptions(1, 2, 6),
      mode: "double",
      profile: { coverAlone: false, detectSpreads: false },
    });
    expect(drawn()).toStrictEqual(["/image/1/image", "/image/2/image"]);

    press("ArrowRight");
    await settle(200);

    expect(pageQueries()[0]?.variables).toMatchObject({
      filter: { page: 2, per_page: 2 },
    });
    expect(drawn()).toStrictEqual(["/image/3/image", "/image/4/image"]);
    expect(
      world.box.lightbox.querySelector(".manga-reader-counter")?.textContent
    ).toBe("3 / 6");
  });

  it("keeps the global pairing phase when a window starts mid-list", async () => {
    settings.readerTakeover = "everything";
    await startReader({
      ...standaloneOptions(3, 2, 10),
      mode: "double",
      profile: { coverAlone: true, detectSpreads: false },
    });

    expect(drawn(), "image 5 keeps its global partner image 4").toStrictEqual([
      "/image/4/image",
      "/image/5/image",
    ]);
  });

  it("keeps the column zoom when a chunk grows the window", async () => {
    settings.readerTakeover = "everything";
    await startReader({ ...standaloneOptions(1, 2, 6), mode: "scroll" });
    await settle();
    setColumnZoom(2, 0);

    press("ArrowRight");
    await settle(200);

    expect(pageQueries().length).toBe(1);
    expect(columnZoom()).toBe(2);
  });
});

describe("paged gallery loading", () => {
  const directGalleryOptions = {
    galleryId: "7",
    ids: ["1", "2", "3", "4"],
    at: 1,
    total: 4,
  };
  const usePagedDirectGallery = (defaultPageSize = 2) => {
    settings.galleryLoading = "paged";
    settings.readerTakeover = "all";
    settings.manageChapters = false;
    answers.galleryDefaultPageSize = defaultPageSize;
  };

  it("uses the gallery Images list's current page size when paged", async () => {
    settings.galleryLoading = "paged";
    settings.readerTakeover = "all";
    await startReader({
      galleryId: "9",
      ids: ["1", "2", "3", "4"],
      filtered: {
        pages: [{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }],
        filter: {
          searchTerm: "needle",
          criteria: [{ id: "tag" }],
          currentPage: 1,
          itemsPerPage: 2,
        },
        effectiveFilter: filterModel({
          galleryId: "9",
          searchTerm: "needle",
          criteria: [{ id: "tag" }],
          currentPage: 1,
          itemsPerPage: 2,
          sortBy: "title",
          sortDirection: "DESC",
        }),
        totalCount: 4,
      },
      carousel: { ids: ["1", "2"], current: 1, total: 4 },
      counterText: "1 / 4",
    });
    await settle(120);

    expect(drawn()).toStrictEqual(["/image/1/image"]);
    expect(pageQueries()[0]?.variables).toMatchObject({
      filter: { page: 1, per_page: 2 },
    });
  });

  it("keeps chapters with paged gallery loading", async () => {
    settings.galleryLoading = "paged";
    settings.readerTakeover = "all";
    settings.manageChapters = true;
    const world = await startReader({
      galleryId: "10",
      ids: ["1", "2", "3"],
      customFields: {
        "plugin.mangaTools.chapters": JSON.stringify({
          v: 1,
          chapters: [
            { title: "A", files: ["1"] },
            { title: "B", files: ["3"] },
          ],
        }),
      },
    });
    await settle(120);

    expect(
      world.box.lightbox.querySelector(".manga-reader-chapter-menu")
    ).toBeTruthy();
  });

  it("pages physical file occurrences without losing duplicates", async () => {
    settings.galleryLoading = "paged";
    settings.readerTakeover = "all";
    settings.manageChapters = true;
    const world = await startReader({
      galleryId: "11",
      ids: ["1"],
      at: 1,
      total: 1,
      physical: [
        { fileId: "f1", imageId: "1" },
        { fileId: "f2", imageId: "1" },
      ],
      counterText: "1 / 2",
    });
    await settle(120);

    expect(
      queries.some((query) => query.text.includes("MangaReaderPhysicalIndex")),
      "the physical index is read in chunks"
    ).toBe(true);
    expect(
      world.box.lightbox.querySelector(".manga-reader-counter")?.textContent
    ).toBe("1 / 2");
    expect(drawn()).toStrictEqual(["/image/1/image"]);
  });

  it("keeps double-page spreads across page chunks", async () => {
    settings.galleryLoading = "paged";
    settings.readerTakeover = "all";
    answers.galleryDefaultPageSize = 2;
    await startReader({
      galleryId: "12",
      ids: ["1", "2", "3", "4"],
      at: 1,
      total: 4,
      mode: "double",
      profile: { coverAlone: false, detectSpreads: false },
    });
    await settle(100);
    expect(drawn()).toStrictEqual(["/image/1/image", "/image/2/image"]);
    expect(pageQueries()[0]?.variables).toMatchObject({
      filter: { page: 1, per_page: 2 },
    });

    press("ArrowRight");
    await settle(400);
    expect(pageQueries()[pageQueries().length - 1]?.variables).toMatchObject({
      filter: { page: 2, per_page: 2 },
    });
    expect(drawn()).toStrictEqual(["/image/3/image", "/image/4/image"]);
  });

  it("uses the configured gallery page size for a direct gallery opening", async () => {
    settings.galleryLoading = "paged";
    settings.readerTakeover = "all";
    answers.galleryDefaultPageSize = 500;
    answers.readerGallery = {
      id: "7",
      custom_fields: { "plugin.mangaTools.manga": "true" },
      pages: [
        { id: "1", width: 1000, height: 1500 },
        { id: "2", width: 1000, height: 1500 },
      ],
    };

    await startReader({
      galleryId: "7",
      ids: ["1", "2"],
      at: 1,
      total: 2,
    });
    await settle(80);

    const defaultQuery = queries.find((query) =>
      query.text.includes("MangaReaderDefaultFilters")
    );
    expect(defaultQuery).toBeTruthy();
    const indexQuery = queries.find((query) =>
      query.text.includes("MangaReaderGalleryIndex")
    );
    expect(indexQuery).toBeTruthy();
    const pageQuery = pageQueries()[0];
    expect(pageQuery).toBeTruthy();
    expect(pageQuery.variables).toMatchObject({
      filter: { page: 1, per_page: 500 },
    });
    expect(drawn()).toStrictEqual(["/image/1/image"]);
    expect(document.querySelector(".manga-reader-counter")?.textContent).toBe(
      "1 / 2"
    );
  });

  it("reloads a cached paged gallery when the default page size changes", async () => {
    usePagedDirectGallery(2);
    await startReader(directGalleryOptions);
    await settle(150);
    expect(pageFilterValues("per_page")).toStrictEqual([2]);

    document.querySelector(".Lightbox")?.remove();
    await settle();
    answers.galleryDefaultPageSize = 4;
    await startReader(directGalleryOptions);
    await settle(300);

    expect(pageFilterValues("per_page")).toStrictEqual([2, 4]);
  });

  it("refreshes a cached paged gallery when its image count changes", async () => {
    usePagedDirectGallery(2);
    const indexQueries = () =>
      queries.filter((query) => query.text.includes("MangaReaderGalleryIndex"))
        .length;
    await startReader(directGalleryOptions);
    await settle(150);
    const first = indexQueries();

    document.querySelector(".Lightbox")?.remove();
    await settle();
    answers.readerImageCount = 6;
    await startReader(directGalleryOptions);
    await settle(300);

    expect(indexQueries()).toBeGreaterThan(first);
  });

  it("hands a paged gallery back when its page chunk fails", async () => {
    usePagedDirectGallery(2);
    answers.failPageQueries = true;
    const world = await startReader({
      galleryId: "7",
      ids: ["1", "2"],
      at: 1,
      total: 2,
    });
    await settle(200);

    expect(world.box.lightbox.classList.contains("manga-reader-active")).toBe(
      false
    );
    expect(world.box.lightbox.classList.contains("manga-reader-takeover")).toBe(
      false
    );
  });
});
