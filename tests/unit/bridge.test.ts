// @vitest-environment jsdom
/**
 * The handover to Stash's lightbox: what the plugin hands it, and what it
 * deliberately leaves out.
 *
 * Ported from the bridge block of `tests/reader/09-chapters.js`. The bridge is a
 * component that publishes a handle through `useLightbox`; the reader then asks
 * Stash's lightbox to show the plugin's list. The *shape* of that request is the
 * contract with a component this plugin does not own, so it is pinned here.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import { lightboxShows, patches } from "./fakes/plugin-api";
import {
  bridged,
  installBridge,
  openReader,
} from "../../src/features/lightbox/stash/bridge";
import type { LightboxImage } from "../../src/features/lightbox/stash/stash-lightbox";
import { handOverChapters } from "../../src/features/lightbox/reader-gallery";
import { reader } from "../../src/features/lightbox/reader-state";
import type { MangaReaderGallery } from "../../src/features/lightbox/types";

const images = [
  { id: "801", paths: { image: "/image/801/image" } },
  { id: "802", paths: { image: "/image/802/image" } },
] as unknown as LightboxImage[];

const last = () =>
  lightboxShows[lightboxShows.length - 1] as Record<string, unknown>;

/** Mounts the bridge the way the installed patch does */
function mountBridge() {
  installBridge();
  const patch = patches.find(
    (entry) => entry.target === "ImageList" && entry.order === "after"
  );
  expect(
    patch,
    "the bridge is mounted from ImageList's own output"
  ).toBeTruthy();
  const tree = (patch?.fn as (props: unknown, result: unknown) => unknown)(
    {},
    null
  );
  return render(tree as React.ReactElement);
}

beforeEach(() => {
  cleanup();
  lightboxShows.length = 0;
  patches.length = 0;
  reader.openingCanonical = null;
  reader.handedFor = null;
  reader.place = -1;
});

describe("handing the reader's list to Stash's lightbox", () => {
  it("sends the whole list as one page of everything", () => {
    mountBridge();
    expect(bridged(), "the component publishes a handle").toBe(true);

    openReader({ images, totalCount: 5, at: 0 });

    expect(last()).toStrictEqual({
      images,
      isLoading: false,
      pages: 1,
      page: 1,
      pageCallback: undefined,
      pageSize: images.length,
      totalCount: 5,
      initialIndex: 0,
      slideshowEnabled: false,
      slideshowAutostart: false,
    });
  });

  it("is mounted from every list that can open a lightbox", () => {
    installBridge();
    expect(
      patches.map((entry) => [entry.target, entry.order]),
      "the gallery lists and the navbar present on every route"
    ).toStrictEqual([
      ["ImageList", "after"],
      ["HeaderImage", "after"],
      ["GalleryList", "after"],
      ["MainNavBar.UtilityItems", "after"],
      ["FilteredImageList", "before"],
    ]);
  });

  it("wraps FilteredImageList's filter hook with one stable identity", () => {
    installBridge();
    const patch = patches.find(
      (entry) =>
        entry.target === "FilteredImageList" && entry.order === "before"
    );
    const filterHook = (filter: unknown) => filter;
    const first = (patch?.fn as (...args: unknown[]) => unknown[])({
      filterHook,
      chapters: [],
    })[0] as { filterHook: unknown };
    const second = (patch?.fn as (...args: unknown[]) => unknown[])({
      filterHook,
      chapters: [],
    })[0] as { filterHook: unknown };

    expect(first.filterHook).not.toBe(filterHook);
    expect(second.filterHook).toBe(first.filterHook);
  });

  it("publishes a handle from the GalleryList patch", () => {
    installBridge();
    const patch = patches.find((entry) => entry.target === "GalleryList");
    const tree = (patch?.fn as (props: unknown, result: unknown) => unknown)(
      {},
      null
    );
    const view = render(tree as React.ReactElement);
    expect(bridged()).toBe(true);
    view.unmount();
  });

  it("sends the starting place only when one was asked for", () => {
    mountBridge();

    openReader({ images, totalCount: 5 });
    expect(
      "initialIndex" in last(),
      "handing a list to a lightbox that is already up must leave its place alone"
    ).toBe(false);
  });

  it("marks a canonical Chapters-tab opening for the reader", () => {
    mountBridge();

    openReader({
      images,
      totalCount: 5,
      at: 1,
      canonicalGalleryId: "77",
    });

    expect(reader.openingCanonical).toStrictEqual({
      galleryId: "77",
      imageId: "802",
    });

    openReader({ images, totalCount: 5 });
    expect(reader.openingCanonical).toBeNull();
  });

  it("aligns Stash's index and hands over again when the image list changes", () => {
    mountBridge();
    const lightbox = document.createElement("div");
    const gallery = {
      id: "99",
      images,
    } as unknown as MangaReaderGallery;
    reader.place = 1;

    handOverChapters(lightbox, gallery);
    expect(last().initialIndex, "Stash's index follows the reader page").toBe(
      1
    );
    expect(lightboxShows.length).toBe(1);

    handOverChapters(lightbox, gallery);
    expect(lightboxShows.length, "an unchanged list is not handed twice").toBe(
      1
    );

    handOverChapters(lightbox, {
      ...gallery,
      images: [...images],
    });
    expect(lightboxShows.length, "a refreshed list is handed over again").toBe(
      2
    );
    expect(last().initialIndex).toBe(1);
  });

  it("sends a still carousel, so Stash's timer cannot move it underneath", () => {
    mountBridge();
    openReader({ images, totalCount: 5 });

    expect(
      last().slideshowEnabled,
      "Stash can open with its slideshow running"
    ).toBe(false);
    expect(last().slideshowAutostart).toBe(false);
  });

  it("says nothing when no bridge is mounted", () => {
    // Nothing happens — an honest answer: a page with no list behind the
    // lightbox has nothing to replace, and Stash's own chapters are already right.
    expect(() => openReader({ images, totalCount: 5 })).not.toThrow();
    expect(lightboxShows.length).toBe(0);
  });

  it("stops publishing the handle when it unmounts", () => {
    const view = mountBridge();
    expect(bridged()).toBe(true);

    view.unmount();
    expect(bridged(), "an unmounted bridge is not asked").toBe(false);
  });
});
