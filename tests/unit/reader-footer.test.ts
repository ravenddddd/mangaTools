// @vitest-environment jsdom
/**
 * The footer's image link: corrected in place to the page on screen, and kept out
 * of Stash's router so the browser follows the corrected href.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { drawn, galleryOf, settle, startReader, turn } from "../support/reader";
import {
  fetchGallery,
  pathOrder,
} from "../../src/features/lightbox/stash/stash-lightbox";

const IDS = ["401", "402", "403", "404", "405"];

const footerLink = (world: Awaited<ReturnType<typeof startReader>>) =>
  world.box.lightbox.querySelector(
    ".Lightbox-footer-center .image-link"
  ) as HTMLAnchorElement;

const openFooter = async () => {
  const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
  return { world, link: footerLink(world) };
};

beforeEach(() => {
  resetClient();
});

describe("the footer's image link", () => {
  it("names and links the page on screen, and follows a turn", async () => {
    const { world, link } = await openFooter();
    expect(link).toBeTruthy();
    expect(link.textContent).toBe("401.jpg");
    expect(link.getAttribute("href")).toBe("/images/401");

    turn(world.box);
    await settle();

    expect(link.textContent).toBe("402.jpg");
    expect(link.getAttribute("href")).toBe("/images/402");
  });

  it("names the second page of a pair in the footer, chapter and counter", async () => {
    const world = await startReader({
      galleryId: "88",
      ids: IDS,
      at: 3,
      mode: "double",
      customFields: {
        "plugin.mangaTools.chapters": JSON.stringify({
          v: 1,
          chapters: [{ title: "Second", files: ["403"], images: ["403"] }],
        }),
      },
    });
    expect(drawn()).toStrictEqual(["/image/402/image", "/image/403/image"]);
    expect(
      world.box.lightbox.querySelector(".manga-reader-counter")?.textContent
    ).toBe("3 / 5");

    const link = footerLink(world);
    expect(
      link.textContent,
      "the footer names the page the counter names"
    ).toBe("403.jpg");
    expect(link.getAttribute("href")).toBe("/images/403");
    expect(
      world.box.lightbox.querySelector(".manga-reader-chapter")?.textContent,
      "and the chapter header follows the same page"
    ).toBe("Second");
  });

  it("passes the gallery's files and folder so untitled galleries still get a name", async () => {
    galleryOf("91", ["401"], {
      title: "",
      files: [{ path: "/data/comics/untitled.zip" }],
      folder: null,
    });
    const fileGallery = await fetchGallery("91", pathOrder(), false);
    expect(fileGallery.images[0]?.galleries[0]).toStrictEqual({
      id: "91",
      title: "",
      files: [{ path: "/data/comics/untitled.zip" }],
      folder: null,
    });

    galleryOf("92", ["401"], {
      title: "",
      files: [],
      folder: { path: "/data/comics/untitled-folder" },
    });
    const folderGallery = await fetchGallery("92", pathOrder(), false);
    expect(folderGallery.images[0]?.galleries[0]).toStrictEqual({
      id: "92",
      title: "",
      files: [],
      folder: { path: "/data/comics/untitled-folder" },
    });
  });

  it("stops the click before Stash's router and leaves the browser to follow href", async () => {
    const { link } = await openFooter();
    let reachedRouter = false;
    const onClick = () => {
      reachedRouter = true;
    };
    document.addEventListener("click", onClick);
    try {
      const event = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
      });
      link.dispatchEvent(event);
      expect(reachedRouter).toBe(false);
      expect(event.defaultPrevented).toBe(false);
    } finally {
      document.removeEventListener("click", onClick);
    }
  });
});
