// @vitest-environment jsdom
/**
 * The reader, driving the real modules in jsdom.
 *
 * The old suite builds Stash's lightbox in a hand-written DOM stub and requires
 * the bundle. This builds the same markup with real elements, points the fake
 * client at a gallery, and lets `install()` do what it does on a page — which is
 * the foundation every reader section needs before it can be ported.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient, storeOf } from "./fakes/store";
import { buildLightbox, drawn, galleryOf, settle } from "../support/reader";
import { install } from "../../src/features/lightbox/reader";
import { readingPageIdNow } from "../../src/features/lightbox/reader-state";

const IDS = ["701", "702", "703", "704", "705"];

beforeEach(() => {
  document.body.innerHTML = "";
  resetClient();
  galleryOf("7", IDS);
  window.history.replaceState({}, "", "/galleries/7");
});

describe("the reader in jsdom", () => {
  it("takes the lightbox over and draws its pages", async () => {
    await storeOf([
      { id: "7", custom_fields: { "plugin.mangaTools.manga": "true" } },
    ]);

    buildLightbox(3, 5, IDS);
    install();
    // The observer only sees what happens after it is watching.
    document.body.appendChild(document.createElement("span"));
    await settle();

    expect(
      document.querySelector(".manga-reader-active"),
      "the takeover marks the lightbox as its own"
    ).toBeTruthy();
    expect(document.body.classList.contains("manga-reader-scrollbar")).toBe(
      true
    );
    expect(drawn().length).toBeGreaterThan(0);
    expect(readingPageIdNow("7")).toBe("703");

    document.querySelector(".Lightbox")?.remove();
    document.body.appendChild(document.createElement("span"));
    await settle();
    expect(document.body.classList.contains("manga-reader-scrollbar")).toBe(
      false
    );
    expect(
      readingPageIdNow("7"),
      "the last page stays available for the Chapters tab after closing"
    ).toBe("703");
  });
});
