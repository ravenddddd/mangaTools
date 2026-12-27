// @vitest-environment jsdom
/**
 * The reader's loading indicators: one spinner per page box while its image
 * loads, and one covering the display while a gallery read is pending.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { fireEvent } from "@testing-library/react";
import { resetClient } from "./fakes/store";
import {
  container,
  holdGallery,
  holdImages,
  releaseImages,
  settle,
  startReader,
} from "../support/reader";
import { settings } from "../../src/core/settings";
import {
  CLASS_LOADING,
  CLASS_PAGE_ERROR,
  CLASS_PAGE_SPINNER,
} from "../../src/features/lightbox/loading";
import { renderStage, unmountStage } from "../../src/features/lightbox/stage";

const IDS = ["401", "402", "403", "404", "405"];

/** Mimics Stash's busy lightbox: the indicator sits directly under `.Lightbox`. */
function stashBusy(lightbox: Element): void {
  const spinner = document.createElement("div");
  spinner.className = "LoadingIndicator";
  lightbox.appendChild(spinner);
}

/** Makes the fake browser report every image as a complete 1000px one. */
function completeImages() {
  return vi
    .spyOn(HTMLImageElement.prototype, "naturalWidth", "get")
    .mockReturnValue(1000);
}

beforeEach(() => {
  resetClient();
  settings.readerTakeover = "manga";
  settings.galleryLoading = "all";
});

describe("page-level spinners", () => {
  it("puts one spinner in each scroll row and removes it when the image loads", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      mode: "scroll",
    });
    const rows = [
      ...(world.container?.querySelectorAll(".manga-reader-scroll-page") || []),
    ] as HTMLElement[];
    expect(rows.length).toBe(5);
    for (const row of rows) {
      expect(row.querySelectorAll("." + CLASS_PAGE_SPINNER).length).toBe(1);
      expect(
        row.querySelector(".LoadingIndicator .spinner-border")
      ).not.toBeNull();
      expect(
        row.querySelector(".LoadingIndicator-message"),
        "a page-level indicator has no sentence"
      ).toBeNull();
    }

    const first = rows[0].querySelector("img") as HTMLImageElement;
    expect(first.classList.contains("is-loading")).toBe(true);
    fireEvent.load(first);
    await settle();

    expect(rows[0].querySelector("." + CLASS_PAGE_SPINNER)).toBeNull();
    expect(first.classList.contains("is-loading")).toBe(false);
    expect(rows[1].querySelector("." + CLASS_PAGE_SPINNER)).not.toBeNull();
  });

  it("keeps the spinner while the loaded image is still decoding", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      mode: "scroll",
    });
    const row = world.container?.querySelector(
      ".manga-reader-scroll-page"
    ) as HTMLElement;
    const image = row.querySelector("img") as HTMLImageElement;

    holdImages();
    try {
      fireEvent.load(image);
      await settle();
      expect(
        row.querySelector("." + CLASS_PAGE_SPINNER),
        "the spinner stays until the image can paint"
      ).not.toBeNull();
      expect(image.classList.contains("is-loading")).toBe(true);

      releaseImages();
      await settle();
      expect(row.querySelector("." + CLASS_PAGE_SPINNER)).toBeNull();
      expect(image.classList.contains("is-loading")).toBe(false);
    } finally {
      releaseImages();
    }
  });

  it("stops the spinner and shows a failure when an image errors", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      mode: "scroll",
    });
    const row = world.container?.querySelector(
      ".manga-reader-scroll-page"
    ) as HTMLElement;
    const image = row.querySelector("img") as HTMLImageElement;

    fireEvent.error(image);
    await settle();

    expect(row.querySelector("." + CLASS_PAGE_SPINNER)).toBeNull();
    expect(image.classList.contains("is-failed")).toBe(true);
    expect(row.querySelector("." + CLASS_PAGE_ERROR)?.textContent).toContain(
      "Image failed to load"
    );
  });

  it("shows a cached page on its first paint rather than a loading frame", () => {
    const naturalWidth = completeImages();
    const host = document.createElement("div");
    try {
      renderStage(host, {
        kind: "screen",
        pages: [{ url: "/image/1/image", alt: "1" }],
      });

      const image = host.querySelector("img") as HTMLImageElement;
      expect(
        image.classList.contains("is-loading"),
        "a complete image is not hidden behind the loading class"
      ).toBe(false);
      expect(host.querySelector("." + CLASS_PAGE_SPINNER)).toBeNull();
    } finally {
      unmountStage();
      naturalWidth.mockRestore();
    }
  });

  it("gives each page of a double spread its own spinner and shape", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
      profile: { coverAlone: false, detectSpreads: false },
    });
    const pages = [
      ...(world.container?.querySelectorAll(".manga-reader-page") || []),
    ] as HTMLElement[];
    expect(pages.length).toBe(2);
    for (const page of pages) {
      expect(page.style.aspectRatio).toBe("1000 / 1500");
      expect(page.querySelectorAll("." + CLASS_PAGE_SPINNER).length).toBe(1);
    }

    fireEvent.load(pages[0].querySelector("img") as HTMLImageElement);
    await settle();

    expect(pages[0].querySelector("." + CLASS_PAGE_SPINNER)).toBeNull();
    expect(pages[1].querySelector("." + CLASS_PAGE_SPINNER)).not.toBeNull();
  });
});

describe("the data-level spinner", () => {
  it("covers the display until the gallery read answers", async () => {
    const release = holdGallery();

    const world = await startReader({ galleryId: "10", ids: IDS });
    expect(world.container).toBeNull();
    const overlay = world.box.lightbox.querySelector("." + CLASS_LOADING);
    const indicator = overlay?.querySelector(".LoadingIndicator");
    expect(indicator, "uses the copied Stash LoadingIndicator").not.toBeNull();
    expect(indicator?.querySelector(".spinner-border")).not.toBeNull();
    expect(
      indicator?.querySelector(".LoadingIndicator-message"),
      "the data-level indicator shows no sentence"
    ).toBeNull();
    expect(
      indicator?.querySelector(".sr-only")?.textContent,
      "the spinner keeps its hidden accessible label"
    ).toContain("Loading");

    release();
    await settle(150);

    expect(world.box.lightbox.querySelector("." + CLASS_LOADING)).toBeNull();
    expect(container()).not.toBeNull();
  });

  it("covers the lightbox while Stash has not rendered its display yet", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS });
    expect(container()).not.toBeNull();

    world.box.lightbox.remove();
    const lightbox = document.createElement("div");
    lightbox.className = "Lightbox";
    stashBusy(lightbox);
    document.body.appendChild(lightbox);
    await settle();

    const overlay = lightbox.querySelector("." + CLASS_LOADING);
    expect(
      overlay?.parentElement,
      "the overlay sits on the lightbox while the display is absent"
    ).toBe(lightbox);
    expect(
      overlay?.querySelector(".LoadingIndicator .spinner-border")
    ).not.toBeNull();

    const display = document.createElement("div");
    display.className = "Lightbox-display";
    lightbox.appendChild(display);
    await settle();
    expect(
      overlay?.parentElement,
      "once Stash renders the display, the overlay moves inside it"
    ).toBe(display);
  });

  it("puts the overlay back when Stash replaces the display with a spinner", async () => {
    const world = await startReader({ galleryId: "9", ids: IDS });
    world.box.lightbox.querySelector(".Lightbox-display")?.remove();
    stashBusy(world.box.lightbox);
    await settle();

    const overlay = world.box.lightbox.querySelector("." + CLASS_LOADING);
    expect(
      overlay?.parentElement,
      "a detached container does not count as something to draw on"
    ).toBe(world.box.lightbox);
  });

  it("is never shown for images the browser already has", async () => {
    const naturalWidth = completeImages();
    try {
      const world = await startReader({ galleryId: "9", ids: ["1"] });
      expect(
        world.container?.querySelector("." + CLASS_PAGE_SPINNER)
      ).toBeNull();
    } finally {
      naturalWidth.mockRestore();
    }
  });
});
