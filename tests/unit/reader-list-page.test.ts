// @vitest-environment jsdom
/**
 * A paged Stash list follows the reader across its page boundaries.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import {
  drawn,
  press,
  settle,
  standaloneOptions,
  startReader,
} from "../support/reader";
import { filterModel } from "../support/filter-model";
import { settings } from "../../src/core/settings";

const IDS = ["1", "2", "3", "4", "5", "6"];

const rawFilter = (
  currentPage: number,
  itemsPerPage: number,
  filtered = false
) => ({
  searchTerm: filtered ? "needle" : "",
  criteria: filtered ? [{ id: "tag" }] : [],
  currentPage,
  itemsPerPage,
});

beforeEach(() => {
  resetClient();
  settings.readerTakeover = "manga";
  settings.galleryLoading = "all";
  settings.syncListPage = true;
});

const nextPage = async (wait?: number) => {
  press("ArrowRight");
  await settle(wait);
};

const galleryImagesOptions = ({
  galleryId,
  onChangePage,
  offset = 0,
  totalCount = IDS.length,
  filtered = false,
}: {
  galleryId: string;
  onChangePage: (page: number) => void;
  offset?: number;
  totalCount?: number;
  filtered?: boolean;
}) => {
  const ids = IDS.map((id) => String(Number(id) + offset));
  const raw = rawFilter(2, 2, filtered);
  const images = ids.slice(2, 4).map((id) => ({ id }));
  return {
    galleryId,
    ids,
    filtered: {
      pages: ids.map((id) => ({ id })),
      filter: raw,
      effectiveFilter: filterModel({ ...raw, galleryId }),
      images,
      totalCount,
      onChangePage,
    },
    carousel: { ids: images.map((image) => image.id), current: 1, total: 2 },
    counterText: `3 / ${totalCount}`,
  };
};

describe("paged gallery Images lists", () => {
  it("moves the list to the next page when the reader crosses its boundary", async () => {
    const onChangePage = vi.fn();
    await startReader(galleryImagesOptions({ galleryId: "7", onChangePage }));
    expect(drawn()).toStrictEqual(["/image/3/image"]);
    expect(onChangePage).not.toHaveBeenCalled();

    await nextPage();
    expect(
      onChangePage,
      "the fourth image is still on page 2"
    ).not.toHaveBeenCalled();

    await nextPage();
    expect(onChangePage).toHaveBeenCalledTimes(1);
    expect(onChangePage).toHaveBeenLastCalledWith(3);

    await nextPage();
    expect(
      onChangePage,
      "the sixth image is still on page 3"
    ).toHaveBeenCalledTimes(1);
  });

  it("follows a filtered list using its own page size", async () => {
    settings.galleryLoading = "paged";
    const onChangePage = vi.fn();
    await startReader(
      galleryImagesOptions({
        galleryId: "8",
        onChangePage,
        offset: 10,
        filtered: true,
      })
    );

    await nextPage();
    await nextPage();
    expect(onChangePage).toHaveBeenCalledTimes(1);
    expect(onChangePage).toHaveBeenLastCalledWith(3);
  });

  it("stays off when the list page sync setting is disabled", async () => {
    settings.syncListPage = false;
    const onChangePage = vi.fn();
    await startReader(galleryImagesOptions({ galleryId: "10", onChangePage }));

    await nextPage();
    await nextPage();
    expect(onChangePage).not.toHaveBeenCalled();
  });

  it("does not follow a list whose total disagrees with the reader's pages", async () => {
    const onChangePage = vi.fn();
    await startReader(
      galleryImagesOptions({
        galleryId: "9",
        onChangePage,
        totalCount: IDS.length - 1,
      })
    );

    await nextPage();
    await nextPage();
    expect(onChangePage).not.toHaveBeenCalled();
  });
});

describe("standalone image lists", () => {
  beforeEach(() => {
    settings.readerTakeover = "everything";
  });

  const pageOptions = (
    currentPage: number,
    onChangePage: (page: number) => void
  ) => standaloneOptions(currentPage, 2, IDS.length, onChangePage);

  it("does not request the page the lightbox opened on", async () => {
    const onChangePage = vi.fn();
    await startReader(pageOptions(2, onChangePage));
    expect(onChangePage).not.toHaveBeenCalled();
  });

  it("moves the list when a chunk boundary crosses a list page", async () => {
    const onChangePage = vi.fn();
    await startReader(pageOptions(1, onChangePage));
    expect(drawn()).toStrictEqual(["/image/1/image"]);
    expect(onChangePage).not.toHaveBeenCalled();

    await nextPage();
    expect(onChangePage).not.toHaveBeenCalled();

    await nextPage(400);
    expect(onChangePage).toHaveBeenCalledTimes(1);
    expect(onChangePage).toHaveBeenLastCalledWith(2);
  });

  it("requests the page again after the setting is toggled off and on", async () => {
    const onChangePage = vi.fn();
    await startReader(pageOptions(1, onChangePage));
    await nextPage(400);
    await nextPage(400);
    expect(onChangePage).toHaveBeenCalledTimes(1);
    expect(onChangePage).toHaveBeenLastCalledWith(2);

    settings.syncListPage = false;
    await nextPage();
    expect(
      onChangePage,
      "the disabled setting makes no request"
    ).toHaveBeenCalledTimes(1);

    settings.syncListPage = true;
    press("ArrowLeft");
    await settle();

    expect(onChangePage).toHaveBeenCalledTimes(2);
    expect(onChangePage).toHaveBeenLastCalledWith(2);
  });

  it("debounces the page change while scrolling", async () => {
    const onChangePage = vi.fn();
    await startReader({
      ...pageOptions(1, onChangePage),
      mode: "scroll",
    });

    await nextPage();
    press("ArrowRight");
    await settle(50);
    expect(
      onChangePage,
      "the asking waits for the scroll to settle"
    ).not.toHaveBeenCalled();

    await settle(200);
    expect(onChangePage).toHaveBeenCalledTimes(1);
    expect(onChangePage).toHaveBeenLastCalledWith(2);
  });
});
