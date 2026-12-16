// @vitest-environment jsdom
/**
 * The reader's own header menus.
 *
 * Ported from `tests/reader/10-menus.js`. Nothing else asserts that they open —
 * which is how they shipped dead once: the state changed on a click and nothing
 * redrew, so a reader pressing either of them saw nothing at all.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { settle, startReader } from "../support/reader";

const IDS = ["401", "402", "403", "404", "405", "406", "407", "408"];

const CHAPTERS = JSON.stringify({
  v: 1,
  chapters: [
    { title: "開幕", files: ["402", "403"], images: ["402", "403"] },
    { title: "中盤", files: ["405", "406"], images: ["405", "406"] },
  ],
});

beforeEach(() => {
  resetClient();
});

describe("the header's two menus", () => {
  it("open and close, one at a time", async () => {
    const world = await startReader({
      galleryId: "31",
      ids: IDS,
      at: 1,
      mode: "double",
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    await settle();

    const chrome = world.box.lightbox.querySelector(
      ".manga-reader-chrome"
    ) as HTMLElement;
    expect(chrome).toBeTruthy();

    const menu = (which: string) =>
      chrome.querySelector(".manga-reader-menu-" + which) as HTMLElement;
    const toggle = (which: string) =>
      [...chrome.querySelectorAll(".manga-reader-menu-button")].find(
        (button) => (button as HTMLElement).dataset.opens === which
      ) as HTMLElement;

    expect(menu("chapters").classList.contains("show"), "starts closed").toBe(
      false
    );

    toggle("chapters").click();
    await settle();
    expect(
      menu("chapters").classList.contains("show"),
      "the button in the header opens it"
    ).toBe(true);
    expect(
      [...menu("chapters").querySelectorAll(".manga-reader-chapter-name")].map(
        (item) => item.textContent
      ),
      "onto the gallery's chapters"
    ).toStrictEqual(["開幕", "中盤"]);

    toggle("settings").click();
    await settle();
    expect(
      menu("settings").classList.contains("show"),
      "the other button opens the settings"
    ).toBe(true);
    expect(
      menu("chapters").classList.contains("show"),
      "only one at a time"
    ).toBe(false);
    expect(
      menu("settings").querySelector("#manga-reader-double-page")
    ).toBeTruthy();
  });
});
