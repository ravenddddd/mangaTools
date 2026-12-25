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
import {
  drawn,
  keysAfter,
  layOut,
  settle,
  startReader,
} from "../support/reader";
import { t } from "../../src/i18n";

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
  const chromeOf = (world: Awaited<ReturnType<typeof startReader>>) =>
    world.box.lightbox.querySelector(".manga-reader-chrome") as HTMLElement;
  const menuIn = (chrome: HTMLElement, which: string) =>
    chrome.querySelector(".manga-reader-menu-" + which) as HTMLElement;
  const toggleIn = (chrome: HTMLElement, which: string) =>
    chrome.querySelector(
      '.manga-reader-menu-button[data-opens="' + which + '"]'
    ) as HTMLElement;

  it("open and close, one at a time", async () => {
    const world = await startReader({
      galleryId: "31",
      ids: IDS,
      at: 1,
      mode: "double",
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    await settle();

    const chrome = chromeOf(world);
    expect(chrome).toBeTruthy();

    expect(
      menuIn(chrome, "chapters").classList.contains("show"),
      "starts closed"
    ).toBe(false);

    toggleIn(chrome, "chapters").click();
    await settle();
    expect(
      menuIn(chrome, "chapters").classList.contains("show"),
      "the button in the header opens it"
    ).toBe(true);
    expect(
      [
        ...menuIn(chrome, "chapters").querySelectorAll(
          ".manga-reader-chapter-name"
        ),
      ].map((item) => item.textContent),
      "onto the gallery's chapters"
    ).toStrictEqual(["開幕", "中盤"]);

    toggleIn(chrome, "settings").click();
    await settle();
    expect(
      menuIn(chrome, "settings").classList.contains("show"),
      "the other button opens the settings"
    ).toBe(true);
    expect(
      menuIn(chrome, "chapters").classList.contains("show"),
      "only one at a time"
    ).toBe(false);
    expect(
      menuIn(chrome, "settings").querySelector("#manga-reader-double-page")
    ).toBeTruthy();
  });

  it("shows the localized fallback name for an unnamed chapter in the header", async () => {
    const world = await startReader({
      galleryId: "33",
      ids: IDS,
      at: 2,
      customFields: {
        "plugin.mangaTools.chapters": JSON.stringify({
          v: 1,
          chapters: [{ title: "", files: ["402"], images: ["402"] }],
        }),
      },
    });
    await settle();
    expect(
      chromeOf(world).querySelector(".manga-reader-chapter")?.textContent
    ).toBe(t("mangaTools.chapters.number", { n: 1 }));
  });

  it("closes an open menu without acting on a click outside", async () => {
    const world = await startReader({
      galleryId: "32",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    await settle();
    const chrome = chromeOf(world);
    const before = drawn();
    toggleIn(chrome, "settings").click();
    await settle();
    expect(menuIn(chrome, "settings").classList.contains("show")).toBe(true);

    world.box.navRight.click();
    await settle();
    expect(
      menuIn(chrome, "settings").classList.contains("show"),
      "the menu closes on an outside click"
    ).toBe(false);
    expect(drawn(), "and the click does not turn the page").toStrictEqual(
      before
    );
  });

  it("closes an open menu without closing the lightbox on a letterbox click", async () => {
    const world = await startReader({
      galleryId: "32",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    await settle();
    const chrome = chromeOf(world);
    toggleIn(chrome, "settings").click();
    await settle();
    expect(menuIn(chrome, "settings").classList.contains("show")).toBe(true);

    const keys = await keysAfter(() =>
      world.container?.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true })
      )
    );
    expect(
      menuIn(chrome, "settings").classList.contains("show"),
      "the menu closes"
    ).toBe(false);
    expect(keys, "and the lightbox is not closed").toStrictEqual([]);
  });

  it("keeps the settings menu inside the viewport and draws its icons", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
    });
    const chrome = chromeOf(world);
    const menu = menuIn(chrome, "settings");
    const toggle = toggleIn(chrome, "settings");

    const rect = {
      left: window.innerWidth - 100,
      top: 100,
      width: 320,
      height: 300,
    };
    layOut(menu, rect);
    toggle.click();
    await settle();

    const shift = Number(menu.dataset.shift);
    expect(shift, "pulled back from the right edge").toBeLessThan(0);
    expect(rect.left + shift + rect.width).toBeLessThanOrEqual(
      window.innerWidth
    );
    expect(rect.left + shift).toBeGreaterThanOrEqual(0);
    expect(
      Number.parseFloat(menu.style.maxHeight),
      "capped at the room below its top"
    ).toBeLessThanOrEqual(window.innerHeight - rect.top);
    expect(toggle.querySelector(".fa-icon"), "the settings glyph").toBeTruthy();
    expect(
      menu.querySelector(".popover-header .manga-reader-help-button .fa-icon"),
      "the help glyph sits beside the options heading"
    ).toBeTruthy();
  });
});
