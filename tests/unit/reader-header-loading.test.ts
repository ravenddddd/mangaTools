// @vitest-environment jsdom
/**
 * The header while a gallery is still loading: static controls appear at once,
 * the counter holds a placeholder, and settings can be changed before the
 * gallery answers.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { client } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { container, holdGallery, settle, startReader } from "../support/reader";
import { settings } from "../../src/core/settings";

const IDS = ["401", "402", "403", "404", "405"];

beforeEach(() => {
  resetClient();
  settings.readerTakeover = "manga";
  settings.galleryLoading = "all";
});

describe("the header while the gallery is loading", () => {
  it("shows the static controls and a placeholder counter until the read answers", async () => {
    const release = holdGallery();

    const world = await startReader({ galleryId: "34", ids: IDS, at: 1 });
    const lightbox = world.box.lightbox;
    const chrome = lightbox.querySelector(".manga-reader-chrome");
    expect(
      chrome,
      "the header mounts before the gallery answers"
    ).not.toBeNull();
    expect(
      lightbox.querySelector(".manga-reader-counter")?.textContent,
      "the page counter stays empty until the gallery answers"
    ).toBe("");
    expect(
      lightbox.querySelector('.manga-reader-menu-button[data-opens="settings"]')
    ).not.toBeNull();
    expect(lightbox.querySelector(".manga-reader-close")).not.toBeNull();
    expect(
      lightbox.querySelector(
        '.manga-reader-menu-button[data-opens="chapters"]'
      ),
      "chapters wait for the gallery"
    ).toBeNull();

    release();
    await settle(150);

    expect(lightbox.querySelector(".manga-reader-counter")?.textContent).toBe(
      "1 / 5"
    );
    expect(lightbox.querySelector(".manga-reader-chrome")).toBe(chrome);
  });

  it("lets the reader change settings while loading", async () => {
    const release = holdGallery();

    const world = await startReader({ galleryId: "35", ids: IDS, at: 1 });
    const lightbox = world.box.lightbox;
    const toggle = lightbox.querySelector(
      '.manga-reader-menu-button[data-opens="settings"]'
    ) as HTMLElement;
    toggle.click();
    await settle();
    expect(
      lightbox
        .querySelector(".manga-reader-menu-settings")
        ?.classList.contains("show")
    ).toBe(true);

    const select = lightbox.querySelector(
      "#manga-reader-header-mode"
    ) as HTMLSelectElement;
    select.value = "overlay";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await settle();

    expect(lightbox.classList.contains("manga-reader-header-overlay")).toBe(
      true
    );
    expect(
      lightbox.querySelector(".manga-reader-counter")?.textContent,
      "the page counter stays empty until the gallery answers"
    ).toBe("");

    release();
    await settle(150);
    expect(lightbox.querySelector(".manga-reader-counter")?.textContent).toBe(
      "1 / 5"
    );
  });

  it("updates to the page count before a pending page chunk arrives", async () => {
    settings.galleryLoading = "paged";
    const original = client.query.bind(client);
    let release = () => {};
    const spy = vi.spyOn(client, "query").mockImplementation((options) => {
      const text = String(options.query ?? "");
      if (text.includes("MangaReaderGalleryPage")) {
        return new Promise((resolve) => {
          release = () => resolve(original(options));
        });
      }
      return original(options);
    });
    try {
      const world = await startReader({ galleryId: "36", ids: IDS, at: 1 });
      expect(world.container, "the page chunk is still pending").toBeNull();
      expect(
        world.box.lightbox.querySelector(".manga-reader-counter")?.textContent,
        "the index already gives the page count"
      ).toBe("1 / 5");

      release();
      await settle(150);
      expect(container()).not.toBeNull();
    } finally {
      spy.mockRestore();
      settings.galleryLoading = "all";
    }
  });
});
