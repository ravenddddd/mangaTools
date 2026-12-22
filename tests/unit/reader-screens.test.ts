// @vitest-environment jsdom
/**
 * How a screen arrives.
 *
 * Ported from `tests/reader/04-screens.js`: a screen is fetched as a whole, so it
 * goes up when all of its images are there rather than one at a time — a screen
 * that appeared in two pieces is the flicker the wait exists to avoid.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, queries } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import {
  drawn,
  holdImages,
  press,
  releaseImages,
  settle,
  startReader,
} from "../support/reader";

const IDS = ["401", "402", "403", "404", "405"];

beforeEach(() => {
  resetClient();
  releaseImages();
});

describe("a screen's arrival", () => {
  it("waits for both of its images, then goes up as one", async () => {
    // The cover is up first, so the screen that waits is one the reader turned
    // to — which is the case the wait is for.
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });
    expect(drawn()).toStrictEqual(["/image/401/image"]);

    holdImages();
    press("ArrowRight");
    await settle();

    expect(
      drawn(),
      "the screen being read stays while its pair is arriving"
    ).toStrictEqual(["/image/401/image"]);

    releaseImages();
    await settle();

    expect(drawn(), "and the pair arrives together").toStrictEqual([
      "/image/402/image",
      "/image/403/image",
    ]);
  });

  it("keeps the old lone page's side while the next screen waits", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
      profile: { direction: "ltr", animation: "flip" },
    });
    const container = world.container as HTMLElement;
    expect(container.classList.contains("is-side-right")).toBe(true);

    holdImages();
    press("ArrowRight");
    await settle();
    world.box.lightbox.appendChild(document.createElement("span"));
    await settle();

    expect(
      container.classList.contains("is-side-right"),
      "the old cover does not move while its replacement is loading"
    ).toBe(true);
    expect(drawn()).toStrictEqual(["/image/401/image"]);

    releaseImages();
    await settle();
    expect(drawn()).toStrictEqual(["/image/402/image", "/image/403/image"]);
  });
});

describe("a screen on its way", () => {
  it("does not hold the reader forever when an image is slow", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });

    holdImages();
    press("ArrowRight");

    // The budget is what keeps a page that never arrives from freezing the
    // reader: the screen goes up anyway.
    await new Promise((resolve) => setTimeout(resolve, 350));

    expect(
      drawn(),
      "the screen is shown after the budget, image or not"
    ).toStrictEqual(["/image/402/image", "/image/403/image"]);
  });

  it("is never shown late once the reader has left it", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });

    holdImages();
    press("ArrowRight");
    // A second turn while the first screen is still arriving: whatever was being
    // waited for is not what is being drawn now.
    press("ArrowRight");

    releaseImages();
    await settle();

    expect(
      drawn(),
      "the screen in hand, not the one left behind"
    ).toStrictEqual(["/image/404/image", "/image/405/image"]);
  });
});

describe("the URLs the reader draws", () => {
  it("keeps the image's cache stamp, so the request is the one the browser has", async () => {
    answers.pageQuery = "t=7";
    // A gallery this file has not read yet: the reader keeps a gallery per session,
    // and a cached one is revalidated rather than read.
    const world = await startReader({ galleryId: "81", ids: IDS, at: 1 });
    expect(world.drawn).toStrictEqual(["/image/401/image?t=7"]);
  });

  it("asks in the address bar's order, and re-reads in path when the carousel disagrees", async () => {
    // The fake answers a sort with the list it names, so the address bar's order and
    // the carousel's disagree here — which is the case the reader dislikes: it would
    // draw a book in an order its own counter cannot describe, so it reads path.
    const world = await startReader({
      galleryId: "82",
      ids: IDS,
      at: 1,
      search: "?sortby=date",
    });

    const sorts = queries
      .filter(
        (query) => query.variables && "sort" in (query.variables as object)
      )
      .map((query) => (query.variables as { sort?: string }).sort);
    expect(
      sorts.slice(0, 2),
      "the address bar's order, then path"
    ).toStrictEqual(["date", "path"]);
    expect(world.drawn, "and the path list is what is drawn").toStrictEqual([
      "/image/401/image",
    ]);

    const before = reads().length;
    await startReader({
      galleryId: "82",
      ids: IDS,
      at: 1,
      search: "?sortby=date",
    });
    await settle();
    expect(
      reads().length,
      "the path fallback is cached for the same requested order"
    ).toBe(before);
  });
});

/** The gallery reads, in the order the reader asked for them */
const reads = () =>
  queries.filter(
    (query) => query.variables && "sort" in (query.variables as object)
  );

describe("the gallery read", () => {
  const ALL = ["811", "812", "813", "814", "815", "816", "817", "818"];

  it("is asked once, and never written into Apollo's cache", async () => {
    await startReader({ galleryId: "83", ids: IDS, at: 1 });
    expect(reads().length, "one read for the opening").toBe(1);
    expect(
      reads()[0].fetchPolicy,
      "no-cache: the lightbox's own query lives in that cache, and this one must not " +
        "overwrite it"
    ).toBe("no-cache");

    // The same gallery again in the same session: the reader keeps it, so a second
    // opening — or turning the mode on — is not another request.
    await startReader({ galleryId: "83", ids: IDS, at: 2 });
    expect(
      reads().length,
      "a gallery already read is not asked for again"
    ).toBe(1);
  });

  it("cancels a pending screen reveal when switching to the column", async () => {
    const world = await startReader({ galleryId: "88", ids: IDS, at: 1 });
    const container = world.container as HTMLElement;
    holdImages();
    press("ArrowRight");
    (
      world.box.lightbox.querySelector("#manga-reader-scroll") as HTMLElement
    ).click();
    await settle();
    releaseImages();
    await settle(350);

    expect(container.classList.contains("is-scroll")).toBe(true);
    expect(
      container.querySelector(".manga-reader-screen"),
      "the pending screen does not replace the column rows"
    ).toBeNull();
    expect(
      container.querySelectorAll(".manga-reader-scroll-page").length
    ).toBeGreaterThan(0);
  });

  it("matches a paged carousel in the full list's order", async () => {
    const world = await startReader({
      galleryId: "85",
      ids: ALL,
      at: 1,
      search: "?sortby=date",
      carousel: { ids: ["816", "815", "814"], current: 3 },
    });

    expect(
      reads().map((query) => (query.variables as { sort?: string }).sort),
      "the requested order agrees and is not read again in path"
    ).toStrictEqual(["date"]);
    expect(world.drawn).toStrictEqual(["/image/814/image"]);
  });

  it("matches a filtered carousel as a subsequence of the full list", async () => {
    const world = await startReader({
      galleryId: "87",
      ids: ALL,
      at: 1,
      search: "?sortby=date",
      carousel: { ids: ["815", "813", "811"], current: 2 },
    });

    expect(
      reads().map((query) => (query.variables as { sort?: string }).sort),
      "a non-contiguous filtered subset still agrees"
    ).toStrictEqual(["date"]);
    expect(world.drawn).toStrictEqual(["/image/813/image"]);
  });

  it("reuses a cached gallery for another page of the same carousel", async () => {
    await startReader({
      galleryId: "86",
      ids: ALL,
      at: 1,
      carousel: { ids: ["815", "816", "817"], current: 2 },
    });
    const first = reads().length;
    expect(first, "one read for the first page").toBe(1);

    const second = await startReader({
      galleryId: "86",
      ids: ALL,
      at: 1,
      carousel: { ids: ["816", "817", "818"], current: 2 },
    });
    await settle();

    expect(reads().length, "the cached list covers the second page").toBe(
      first
    );
    expect(second.drawn).toStrictEqual(["/image/817/image"]);
  });
});

describe("where the reader draws", () => {
  it("puts its container inside the display area, beside the carousel", async () => {
    const world = await startReader({ galleryId: "84", ids: IDS, at: 1 });
    const container = world.container as HTMLElement;
    const display = container.parentNode as HTMLElement;
    const carousel = world.box.carousel;

    expect(display.className, "the lightbox's own display area").toBe(
      "Lightbox-display"
    );
    expect(
      Array.from(display.children).indexOf(container),
      "after Stash's carousel rather than in place of it — what keeps React free " +
        "to re-render its own subtree without ours going with it"
    ).toBeGreaterThan(Array.from(display.children).indexOf(carousel));
    expect(
      world.box.lightbox.classList.contains("manga-reader-active"),
      "and the class that hides the carousel"
    ).toBe(true);
  });
});

describe("the next screen", () => {
  it("is warmed, so a turn does not wait for bytes", async () => {
    const warmed: string[] = [];
    const RealImage = window.Image;
    // A wrapper rather than a subclass: jsdom's generated DOM constructors do
    // not hand their prototype to a subclass, so a `src` accessor there never
    // runs. Only the preload's own images are made this way.
    function TrackedImage() {
      const element = new RealImage();
      let value = "";
      Object.defineProperty(element, "src", {
        configurable: true,
        get: () => value,
        set: (next: string) => {
          warmed.push(String(next));
          value = String(next);
        },
      });
      return element;
    }
    (window as unknown as { Image: unknown }).Image = TrackedImage;
    try {
      await startReader({ galleryId: "85", ids: IDS, at: 1 });
    } finally {
      (window as unknown as { Image: unknown }).Image = RealImage;
    }

    expect(
      warmed,
      "the pages of the screens either side, fetched into the browser's cache"
    ).toContain("/image/402/image");
  });
});

describe("the place the reader opens at", () => {
  it("is found by which image is showing, not by counting to it", async () => {
    const world = await startReader({
      galleryId: "86",
      ids: IDS,
      at: 4,
      mode: "double",
      // The address bar names date order; the carousel is showing path order, as
      // it is whenever the lightbox was opened from a different list.
      search: "?sortby=date",
    });

    // Counted down the address bar's list, page 4 would be a different pair; the
    // carousel's fourth slide names 404, and the place is found from that.
    expect(
      world.drawn,
      "the screen holding the image the lightbox is showing"
    ).toStrictEqual(["/image/404/image", "/image/405/image"]);
    expect(
      reads().map((query) => (query.variables as { sort?: string }).sort),
      "and the list that disagreed is thrown away for path order"
    ).toStrictEqual(["date", "path"]);
  });
});
