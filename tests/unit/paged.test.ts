/**
 * Windowed page loading races between chunks.
 */
import { describe, expect, it } from "vitest";
import {
  ensurePageLoaded,
  loadChunk,
  pageBase,
} from "../../src/features/lightbox/paged";
import type { MangaReaderGallery } from "../../src/features/lightbox/types";

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function windowedGallery() {
  const pending = new Map<number, () => void>();
  const gallery: MangaReaderGallery = {
    id: "images:1",
    pages: [{ id: "page-0", width: 100, height: 100, url: "" }],
    images: [],
    order: { sort: "path", direction: "ASC" },
    requestedOrder: { sort: "path", direction: "ASC" },
    canonical: false,
    physicalMode: false,
    pairedWith: "pairing",
    screens: [],
    chapters: [],
    base: 0,
    paging: {
      chunkSize: 1,
      total: 10,
      complete: false,
      loaded: new Set([0]),
      loading: new Map(),
      target: 0,
      fetchChunk: (chunk) =>
        new Promise((resolve) => {
          pending.set(chunk, () =>
            resolve({
              pages: [
                { id: "page-" + chunk, width: 100, height: 100, url: "" },
              ],
              images: [],
            })
          );
        }),
    },
  };
  return { gallery, pending };
}

function completeGallery(
  fetchChunk: (chunk: number) => Promise<{
    pages: { id: string; width: number; height: number; url: string }[];
    images: [];
  }>
): MangaReaderGallery {
  return {
    id: "7",
    pages: [
      { id: "a", width: 100, height: 100, url: "" },
      { id: "b", width: 100, height: 100, url: "" },
    ],
    images: [],
    order: { sort: "path", direction: "ASC" },
    requestedOrder: { sort: "path", direction: "ASC" },
    canonical: true,
    physicalMode: false,
    pairedWith: "pairing",
    screens: [],
    chapters: [],
    paging: {
      chunkSize: 2,
      total: 2,
      complete: true,
      loaded: new Set(),
      loading: new Map(),
      fetchChunk,
    },
  };
}

describe("windowed page chunks", () => {
  it("ignores a stale far chunk that resolves before the latest target", async () => {
    const { gallery, pending } = windowedGallery();
    const changed: number[] = [];

    expect(ensurePageLoaded(gallery, 2, () => changed.push(2))).toBe(false);
    expect(ensurePageLoaded(gallery, 5, () => changed.push(5))).toBe(false);

    pending.get(2)?.();
    await tick();
    expect(pageBase(gallery), "a request the reader passed is dropped").toBe(0);
    expect(changed).toStrictEqual([]);

    pending.get(5)?.();
    await tick();
    expect(pageBase(gallery)).toBe(5);
    expect(gallery.pages.map((page) => page.id)).toStrictEqual(["page-5"]);
    expect(changed).toStrictEqual([5]);
  });

  it("keeps adjacent prefetching while the target stays in the window", async () => {
    const { gallery, pending } = windowedGallery();
    const changed: number[] = [];

    ensurePageLoaded(gallery, 0, () => changed.push(0));
    expect(pending.has(1), "the chunk after the last page is prefetched").toBe(
      true
    );

    pending.get(1)?.();
    await tick();
    expect(gallery.pages.map((page) => page.id)).toStrictEqual([
      "page-0",
      "page-1",
    ]);
    expect(pageBase(gallery)).toBe(0);
    expect(changed).toStrictEqual([0]);
  });

  it("rejects an adjacent answer after the reader moved to a far chunk", async () => {
    const { gallery, pending } = windowedGallery();
    const changed: number[] = [];

    ensurePageLoaded(gallery, 0, () => changed.push(0));
    ensurePageLoaded(gallery, 5, () => changed.push(5));

    pending.get(1)?.();
    await tick();
    expect(pageBase(gallery)).toBe(0);
    expect(gallery.pages).toHaveLength(1);

    pending.get(5)?.();
    await tick();
    expect(pageBase(gallery)).toBe(5);
    expect(changed).toStrictEqual([5]);
  });

  it("does not let an old far chunk replace the latest window", async () => {
    const { gallery, pending } = windowedGallery();
    const paging = gallery.paging;
    if (!paging) throw new Error("expected paging state");

    paging.target = 2;
    const late = loadChunk(gallery, 2);
    paging.target = 5;
    const wanted = loadChunk(gallery, 5);

    pending.get(5)?.();
    expect(await wanted).toBe(true);
    expect(pageBase(gallery)).toBe(5);

    pending.get(2)?.();
    expect(await late).toBe(false);
    expect(pageBase(gallery), "the old chunk is not applied").toBe(5);
  });

  it("marks a grown window for re-screening without changing pairing settings", async () => {
    const { gallery, pending } = windowedGallery();

    ensurePageLoaded(gallery, 0, () => {});
    pending.get(1)?.();
    await tick();

    expect(gallery.pairedWith).toBe("pairing");
    expect(gallery.rescreens).toBe(true);
  });
});

describe("complete page chunks", () => {
  it("rejects a chunk whose pages do not match the index", async () => {
    const gallery = completeGallery(async () => ({
      pages: [
        { id: "b", width: 100, height: 100, url: "/image/b/image" },
        { id: "a", width: 100, height: 100, url: "/image/a/image" },
      ],
      images: [],
    }));

    expect(await loadChunk(gallery, 0)).toBe(false);
    expect(gallery.paging?.loaded.size).toBe(0);
    expect(gallery.pages.map((page) => page.url)).toStrictEqual(["", ""]);
  });

  it("rejects a short chunk without marking it loaded", async () => {
    const gallery = completeGallery(async () => ({
      pages: [{ id: "a", width: 100, height: 100, url: "/image/a/image" }],
      images: [],
    }));

    expect(await loadChunk(gallery, 0)).toBe(false);
    expect(gallery.paging?.loaded.size).toBe(0);
  });

  it("refreshes the page list when chunk details supply URLs", async () => {
    const gallery = completeGallery(async () => ({
      pages: [
        { id: "a", width: 100, height: 100, url: "/image/a/image?t=1" },
        { id: "b", width: 100, height: 100, url: "/image/b/image?t=2" },
      ],
      images: [],
    }));
    const oldPages = gallery.pages;

    expect(await loadChunk(gallery, 0)).toBe(true);
    expect(gallery.paging?.loaded.has(0)).toBe(true);
    expect(gallery.pages).not.toBe(oldPages);
    expect(gallery.pages.map((page) => page.url)).toStrictEqual([
      "/image/a/image?t=1",
      "/image/b/image?t=2",
    ]);
  });
});
