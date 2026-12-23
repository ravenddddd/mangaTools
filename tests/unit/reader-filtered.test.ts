// @vitest-environment jsdom
/**
 * Reading a filtered gallery list.
 *
 * The Images tab hands the lightbox one page of a filtered list. The reader
 * captures the list's effective filter and reads the full filtered result in one
 * query, so its pages and order match what Stash was showing.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { queries } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { drawn, settle, startReader } from "../support/reader";
import { filterModel } from "../support/filter-model";

/** The raw filter Stash handed ImageList */
const rawFilter = {
  searchTerm: "needle",
  criteria: [{ id: "tag" }],
  currentPage: 2,
  itemsPerPage: 2,
};

const filteredQueries = () =>
  queries.filter((query) => query.text.includes("MangaReaderFilteredGallery"));

const fullQueries = () =>
  queries.filter((query) => query.text.includes("MangaReaderGallery"));

beforeEach(() => {
  resetClient();
  document.body.innerHTML = "";
});

describe("a filtered Images-tab lightbox", () => {
  it("reads the full filtered result from the captured effective filter", async () => {
    await startReader({
      galleryId: "737",
      ids: ["701", "702", "703", "704", "705"],
      filtered: {
        pages: [{ id: "702" }, { id: "704" }, { id: "705" }],
        filter: rawFilter,
        effectiveFilter: filterModel({ galleryId: "737" }),
        totalCount: 3,
      },
      carousel: { ids: ["705"], current: 1, total: 1 },
      counterText: "3 / 3",
    });

    expect(drawn()).toStrictEqual(["/image/705/image"]);
    expect(document.querySelector(".manga-reader-counter")?.textContent).toBe(
      "3 / 3"
    );

    const filtered = filteredQueries();
    expect(filtered.length).toBe(1);
    expect(filtered[0].variables).toMatchObject({
      galleryId: "737",
      filter: {
        q: "needle",
        page: 1,
        per_page: -1,
        sort: "title",
        direction: "DESC",
      },
      image_filter: {
        galleries: { value: ["737"], modifier: "INCLUDES" },
        tags: { value: ["9"], modifier: "INCLUDES" },
      },
    });
    expect(fullQueries().length).toBe(0);
    expect(
      queries.some((query) => query.text.includes("image_count")),
      "the filtered list is not revalidated against the gallery image count"
    ).toBe(false);
  });

  it("reads again when the filter changes", async () => {
    await startReader({
      galleryId: "738",
      ids: ["711", "712", "713"],
      filtered: {
        pages: [{ id: "711" }, { id: "713" }],
        filter: { ...rawFilter, currentPage: 1 },
        effectiveFilter: filterModel({
          galleryId: "738",
          searchTerm: "first",
          currentPage: 1,
        }),
        totalCount: 2,
      },
      carousel: { ids: ["711", "713"], current: 1, total: 2 },
      counterText: "1 / 2",
    });
    await settle();

    await startReader({
      galleryId: "738",
      ids: ["711", "712", "713"],
      filtered: {
        pages: [{ id: "712" }],
        filter: { ...rawFilter, searchTerm: "second", currentPage: 1 },
        effectiveFilter: filterModel({
          galleryId: "738",
          searchTerm: "second",
          currentPage: 1,
        }),
        totalCount: 1,
      },
      carousel: { ids: ["712"], current: 1, total: 1 },
      counterText: "1 / 1",
    });

    expect(drawn()).toStrictEqual(["/image/712/image"]);
    const runs = filteredQueries();
    expect(runs.length).toBe(2);
    expect(runs[runs.length - 1].variables).toMatchObject({
      filter: { q: "second" },
    });
  });

  it("does not reuse a filtered cache entry for an unfiltered opening", async () => {
    await startReader({
      galleryId: "739",
      ids: ["721", "722", "723"],
      filtered: {
        pages: [{ id: "722" }],
        filter: { ...rawFilter, currentPage: 1 },
        effectiveFilter: filterModel({
          galleryId: "739",
          searchTerm: "needle",
          currentPage: 1,
        }),
        totalCount: 1,
      },
      carousel: { ids: ["722"], current: 1, total: 1 },
      counterText: "1 / 1",
    });
    await settle();

    await startReader({
      galleryId: "739",
      ids: ["721", "722", "723"],
      at: 1,
    });

    expect(drawn()).toStrictEqual(["/image/721/image"]);
    expect(fullQueries().length).toBe(1);
    expect(filteredQueries().length).toBe(1);
  });

  it("leaves a lightbox whose counter does not match the captured list to the normal path", async () => {
    await startReader({
      galleryId: "740",
      ids: ["731", "732", "733", "734", "735"],
      filtered: {
        pages: [{ id: "732" }],
        filter: { ...rawFilter, currentPage: 1 },
        effectiveFilter: filterModel({
          galleryId: "740",
          searchTerm: "needle",
          currentPage: 1,
        }),
        totalCount: 1,
      },
      carousel: {
        ids: ["731", "732", "733", "734", "735"],
        current: 1,
        total: 5,
      },
      counterText: "1 / 5",
    });

    expect(drawn()).toStrictEqual(["/image/731/image"]);
    expect(filteredQueries().length).toBe(0);
    expect(fullQueries().length).toBe(1);
  });
});
