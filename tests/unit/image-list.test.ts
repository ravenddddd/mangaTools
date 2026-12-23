// @vitest-environment jsdom
/**
 * Capturing Stash's image list and building the full filtered query.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  filteredQueryFor,
  hasListFilter,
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
