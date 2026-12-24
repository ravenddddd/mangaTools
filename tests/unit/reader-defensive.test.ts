// @vitest-environment jsdom
/**
 * What the reader does when something it needs is not there.
 *
 * Ported from `tests/reader/08-defensive.js`. The rule both cases share: a
 * reader that cannot tell where it is must not draw anything, and must say so —
 * and a header it cannot read is nothing to it at all.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import { queries } from "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import {
  buildSceneGalleryPane,
  container,
  drawn,
  layOut,
  pointer,
  settle,
  startReader,
} from "../support/reader";
import { MAX_REINSERTS } from "../../src/features/lightbox/reader";
import { reader } from "../../src/features/lightbox/reader-state";
import { askAboutImage } from "../../src/features/lightbox/reader-gallery";
import { prefetchImage } from "../../src/features/lightbox/reader-input";
import {
  deactivate,
  measureAgain,
} from "../../src/features/lightbox/reader-render";
import { settings } from "../../src/core/settings";

const IDS = ["301", "302", "303"];

beforeEach(() => {
  document.body.innerHTML = "";
  resetClient();
  vi.restoreAllMocks();
});

describe("a gallery Stash cannot answer for", () => {
  it("is not drawn, and the failure is reported", async () => {
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    });

    const world = await startReader({
      galleryId: "9",
      ids: IDS,
      failReaderQuery: true,
    });

    expect(world.container, "nothing is drawn").toBeNull();
    expect(
      errors.some((line) => /could not read this gallery's pages/.test(line)),
      "and the failure is said out loud rather than passed over"
    ).toBe(true);

    const read = queries.length;
    document.body.appendChild(document.createElement("span"));
    await settle();
    document.body.appendChild(document.createElement("span"));
    await settle();
    expect(
      queries.length,
      "a failed gallery is not retried on every DOM mutation"
    ).toBe(read);
  });
});

describe("a container React removes", () => {
  it("is put back on the next pass", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    if (!world.container) throw new Error("the reader drew a container");
    world.container.remove();

    await settle();

    expect(container(), "the same node is attached again").toBe(
      world.container
    );
    expect(
      world.container.parentElement?.classList.contains("Lightbox-display"),
      "under the display"
    ).toBe(true);
    expect(drawn().length, "and the screen is still drawn").toBe(1);
  });
});

describe("a container React keeps removing", () => {
  it("turns the reader off once instead of recreating it forever", async () => {
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    });
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });

    for (let removed = 0; removed <= MAX_REINSERTS; removed++) {
      container()?.remove();
      await settle(25);
    }

    expect(
      container(),
      "the reader stops putting its container back"
    ).toBeNull();
    expect(reader.reinserts, "the limit is not passed again").toBe(
      MAX_REINSERTS + 1
    );
    expect(
      world.box.lightbox.classList.contains("manga-reader-takeover"),
      "the abandoned lightbox is left to Stash"
    ).toBe(false);
    const logged = errors.filter((line) => /keeps removing/.test(line));
    expect(logged.length, "it says why once").toBe(1);

    const before = errors.length;
    document.body.appendChild(document.createElement("span"));
    await settle(25);
    expect(container()).toBeNull();
    expect(
      world.box.lightbox.classList.contains("manga-reader-takeover"),
      "later DOM changes do not claim it again"
    ).toBe(false);
    expect(errors.length, "and stops reacting to further DOM changes").toBe(
      before
    );
  });
});

describe("a lightbox closed mid-gesture", () => {
  it("drops the finger and its document listeners", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    if (!world.container) throw new Error("the reader drew a container");
    layOut(world.container, { left: 0, top: 0, width: 900, height: 600 });
    world.container.dispatchEvent(
      pointer("pointerdown", { id: 1, x: 100, y: 300 })
    );
    expect(reader.touches.size).toBe(1);

    const removed = vi.spyOn(document, "removeEventListener");
    world.box.lightbox.remove();
    await settle();

    expect(reader.touches.size, "the touch is forgotten").toBe(0);
    expect(reader.touchDown, "and no gesture is left").toBeNull();
    expect(reader.touchPan).toBeNull();
    expect(
      removed.mock.calls.map((call) => call[0]),
      "the document listeners are detached"
    ).toEqual(
      expect.arrayContaining([
        "pointermove",
        "pointerup",
        "pointercancel",
        "mousemove",
        "mouseup",
      ])
    );
  });
});

describe("requests for an image's gallery", () => {
  it("deliver the answer to every caller waiting on it", async () => {
    const imageId = "img-waiter-test";
    const seen: number[] = [];
    const before = queries.length;
    const shared = () => seen.push(3);
    try {
      askAboutImage(imageId, () => seen.push(1));
      askAboutImage(imageId, () => seen.push(2));
      askAboutImage(imageId, shared);
      askAboutImage(imageId, shared);
      expect(queries.length - before, "one question").toBe(1);
      await settle(20);
      expect(seen).toStrictEqual([1, 2, 3]);
      expect(reader.galleriesOfImage.get(imageId)).toStrictEqual([]);
      expect(reader.imageWaiters[imageId]).toBeUndefined();
    } finally {
      reader.galleriesOfImage.delete(imageId);
      delete reader.imageWaiters[imageId];
    }
  });
});

describe("a deactivated reader", () => {
  it("does not reclaim the lightbox on resize when takeover is off", async () => {
    const world = await startReader({ galleryId: "86", ids: IDS, at: 1 });
    settings.readerTakeover = "off";
    deactivate();
    measureAgain();
    await settle(25);

    expect(
      world.box.lightbox.classList.contains("manga-reader-takeover"),
      "the deactivated lightbox stays Stash's"
    ).toBe(false);
    settings.readerTakeover = "manga";
  });
});

describe("a header this plugin cannot read", () => {
  it("is nothing to the reader", async () => {
    // Several pages, and nothing that says "N / M" — the place comes from which
    // image is showing, and the counter is not read at all.
    const world = await startReader({
      galleryId: "11",
      ids: IDS,
      counterText: "1",
    });

    expect(world.drawn, "the pages are drawn all the same").toStrictEqual([
      "/image/301/image",
    ]);
  });
});

describe("prefetching the image under the pointer", () => {
  const lookups = () =>
    queries.filter((query) => query.text.includes("MangaReaderImageGalleries"))
      .length;

  it("asks only for a primary press on a bare image", async () => {
    window.history.replaceState({}, "", "/scenes/1");
    const card = document.createElement("div");
    card.className = "gallery-card";
    const cover = document.createElement("img");
    cover.src = "/image/401/image";
    card.appendChild(cover);
    const bare = document.createElement("img");
    bare.src = "/image/402/image";
    document.body.append(card, buildSceneGalleryPane(bare));
    const before = lookups();

    const press = (target: Element, button: number) => {
      prefetchImage({ target, button } as unknown as Event);
    };
    press(cover, 2);
    press(cover, 0);
    await settle(20);
    expect(lookups() - before, "right clicks and card covers ask nothing").toBe(
      0
    );

    press(bare, 0);
    await settle(20);
    expect(lookups() - before, "a primary press on a bare image asks").toBe(1);
    reader.galleriesOfImage.delete("402");
  });

  it("asks nothing on an ordinary image list", async () => {
    window.history.replaceState({}, "", "/images");
    const bare = document.createElement("img");
    bare.src = "/image/403/image";
    document.body.appendChild(bare);
    const before = lookups();

    prefetchImage({ target: bare, button: 0 } as unknown as Event);
    await settle(20);

    expect(lookups() - before, "an image list is not a gallery").toBe(0);
  });

  it("bounds the cached gallery answers", async () => {
    const ids = Array.from({ length: 129 }, (_, index) => "lru-" + index);
    try {
      for (const id of ids) askAboutImage(id);
      await settle(20);

      expect(
        reader.galleriesOfImage.size,
        "the cache keeps only its most recent answers"
      ).toBeLessThanOrEqual(128);
      expect(reader.galleriesOfImage.get(ids[0])).toBeUndefined();
      expect(reader.galleriesOfImage.get(ids[128])).toStrictEqual([]);
    } finally {
      reader.galleriesOfImage = new Map();
      reader.imageWaiters = {};
    }
  });
});
