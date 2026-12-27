// @vitest-environment jsdom
/**
 * Capturing Stash's image list and building the full filtered query.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  currentImageListPager,
  currentImageListSnapshot,
  filteredQueryFor,
  hasListFilter,
  pagedQueryFor,
  publishImageListProps,
  resetImageListCapture,
  wrapImageListFilterHook,
} from "../../src/features/lightbox/stash/image-list";
import { filterModel } from "../support/filter-model";

/** Captures a list and its effective filter as the bridge patches would */
function capture(
  rawFilter: Record<string, unknown>,
  effectiveFilter: ReturnType<typeof filterModel>
): void {
  publishImageListProps({
    filter: rawFilter,
    images: [{ id: "91" }],
    totalCount: 3,
  });
  wrapImageListFilterHook(() => effectiveFilter)(rawFilter);
}

beforeEach(() => {
  window.history.replaceState({}, "", "/galleries/77");
  resetImageListCapture();
});

describe("capturing a filtered image list", () => {
  it("freezes the effective filter as one full-result query", () => {
    const effective = filterModel();
    const raw = {
      searchTerm: "needle",
      criteria: [{ id: "tag" }],
      currentPage: 2,
      itemsPerPage: 40,
    };
    capture(raw, effective);

    const query = filteredQueryFor("77");
    expect(query).not.toBeNull();
    expect(query?.findFilter).toStrictEqual({
      q: "needle",
      page: 1,
      per_page: -1,
      sort: "title",
      direction: "DESC",
    });
    expect(query?.imageFilter).toStrictEqual({
      galleries: { value: ["77"], modifier: "INCLUDES" },
      tags: { value: ["9"], modifier: "INCLUDES" },
    });
    expect(query?.order).toStrictEqual({ sort: "title", direction: "DESC" });
    expect(effective.currentPage, "Stash's filter is not mutated").toBe(2);
    expect(effective.itemsPerPage).toBe(40);
  });

  it("keeps the wrapper identity stable for one filter hook", () => {
    const original = () => filterModel();
    const first = wrapImageListFilterHook(original);
    const second = wrapImageListFilterHook(original);

    expect(first).toBe(second);
    expect(first).not.toBe(original);
  });

  it("ignores lists without a user filter", () => {
    const effective = filterModel({ searchTerm: "", criteria: [] });
    capture(
      { searchTerm: "  ", criteria: [], currentPage: 1, itemsPerPage: 40 },
      effective
    );

    expect(hasListFilter({ searchTerm: "  ", criteria: [] })).toBe(false);
    expect(filteredQueryFor("77")).toBeNull();
  });

  it("only answers for the gallery the list belongs to", () => {
    capture(
      {
        searchTerm: "needle",
        criteria: [{ id: "tag" }],
        currentPage: 1,
        itemsPerPage: 40,
      },
      filterModel({ currentPage: 1 })
    );

    expect(filteredQueryFor("78")).toBeNull();
  });
});

describe("the image list's pager", () => {
  it("keeps Stash's page change callback with the list identity", () => {
    const onChangePage = (): void => {};
    publishImageListProps({
      filter: {
        searchTerm: "",
        criteria: [],
        currentPage: 2,
        itemsPerPage: 10,
      },
      images: [{ id: "11" }, { id: "12" }],
      totalCount: 25,
      onChangePage,
    });

    const pager = currentImageListPager();
    expect(pager?.snapshot).toMatchObject({
      path: "/galleries/77",
      galleryId: "77",
      currentPage: 2,
      itemsPerPage: 10,
      totalCount: 25,
    });
    expect(pager?.onChangePage).toBe(onChangePage);

    resetImageListCapture();
    expect(currentImageListPager()).toBeNull();
  });
});

describe("standalone image list snapshots", () => {
  it("keeps the effective filter across publishes that do not rerun the hook", () => {
    window.history.replaceState({}, "", "/images");
    const raw = {
      searchTerm: "",
      criteria: [],
      currentPage: 1,
      itemsPerPage: 40,
    };
    const effective = filterModel({
      searchTerm: "needle",
      criteria: [{ id: "tag" }],
      galleryId: "",
      currentPage: 1,
      itemsPerPage: 40,
    });
    publishImageListProps({
      filter: raw,
      images: [{ id: "1" }],
      totalCount: 3,
    });
    wrapImageListFilterHook(() => effective)(raw);
    publishImageListProps({
      filter: raw,
      images: [{ id: "1" }],
      totalCount: 3,
    });

    const snapshot = currentImageListSnapshot("");
    expect(snapshot).not.toBeNull();
    expect(pagedQueryFor(snapshot!, 2)?.findFilter).toMatchObject({
      q: "needle",
      page: 2,
      per_page: 40,
    });
  });

  it("does not mutate a snapshot from another path", () => {
    capture(
      {
        searchTerm: "needle",
        criteria: [{ id: "tag" }],
        currentPage: 1,
        itemsPerPage: 40,
      },
      filterModel({ currentPage: 1 })
    );
    const original = currentImageListSnapshot("77")?.filterModel;

    window.history.replaceState({}, "", "/performers/12/images");
    const other = filterModel({ searchTerm: "other", currentPage: 1 });
    wrapImageListFilterHook(() => other)({
      searchTerm: "other",
      criteria: [],
      currentPage: 1,
      itemsPerPage: 40,
    });

    expect(currentImageListSnapshot("77")?.filterModel).toBe(original);
  });
});
