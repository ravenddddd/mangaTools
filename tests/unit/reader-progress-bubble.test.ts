// @vitest-environment jsdom
/**
 * The bar's bubble: a chapter's name while the pointer is on its tick.
 *
 * Ported from `tests/reader/13-progress.js`. The name comes from the plugin's own
 * bubble at once, rather than from a browser tooltip that waits a second before
 * saying anything — and moving off the tick takes the bubble down while leaving
 * it the words it had.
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

describe("the bar's bubble", () => {
  it("names the chapter a tick belongs to, and goes when the pointer does", async () => {
    const world = await startReader({
      galleryId: "31",
      ids: IDS,
      at: 1,
      mode: "double",
      customFields: { "plugin.mangaTools.chapters": CHAPTERS },
    });
    await settle();

    const bar = world.box.lightbox.querySelector(
      ".manga-reader-progress"
    ) as HTMLElement;
    const track = bar.querySelector(
      ".manga-reader-progress-track"
    ) as HTMLElement;
    const ticks = [...bar.querySelectorAll(".manga-reader-progress-node")];
    const line = (which: string) =>
      bar.querySelector(".manga-reader-progress-" + which)?.textContent;

    expect(ticks.length, "one tick per chapter").toBe(2);

    ticks[1].dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    await settle();

    expect(bar.classList.contains("is-showing"), "the bubble is up").toBe(true);
    expect(line("chapter"), "and names the chapter under the pointer").toBe(
      "中盤"
    );
    expect(line("page"), "with no page number in it").toBe("");

    // Off the tick but still on the bar: nothing is named any more.
    track.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    await settle();
    expect(bar.classList.contains("is-showing"), "and takes it down").toBe(
      false
    );
    expect(
      line("chapter"),
      "leaving it the words it had, which is why it does not flash on the way out"
    ).toBe("中盤");
  });
});
