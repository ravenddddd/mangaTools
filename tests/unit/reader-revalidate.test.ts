// @vitest-environment jsdom
/**
 * A cached gallery whose pages change under it.
 *
 * Ported from `tests/reader/17-revalidate.js`. The page list is kept for the
 * session — a gallery is opened and closed again while it is read — and nothing
 * tells this half that an image was deleted on the details page. So a cached
 * gallery is revalidated when it is opened: the count is asked, and the pages are
 * read again only when it disagrees.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { drawn, settle, startReader, turn } from "../support/reader";

beforeEach(() => {
  resetClient();
  answers.readerImageCount = null;
});

describe("a cached gallery", () => {
  it("is read again when its count has moved", async () => {
    const IDS = ["801", "802", "803"];

    const first = await startReader({
      galleryId: "71",
      ids: IDS,
      at: 3,
      marked: true,
    });
    expect(
      drawn(),
      "the first opening draws the page it was opened on"
    ).toStrictEqual(["/image/803/image"]);

    // A page is deleted on the details page, and the gallery opened again: the
    // count disagrees, so the list is read again.
    answers.readerImageCount = 2;
    const second = await startReader({
      galleryId: "71",
      ids: ["801", "802"],
      at: 1,
      marked: true,
    });
    await settle();

    // The reader is put back where it was by image id — page 803 is gone, and the
    // place it held is clamped to the list that is left.
    expect(second.drawn.length).toBe(1);
    expect(
      ["/image/801/image", "/image/802/image"],
      "and the page that was deleted is not one of them"
    ).toContain(second.drawn[0]);

    turn(second.box);
    await settle();
    // The list has two pages now: a turn from the first lands on the last.
    expect(drawn()).toStrictEqual(["/image/802/image"]);
    void first;
  });

  it("is not read again when the count agrees", async () => {
    const IDS = ["801", "802", "803"];
    await startReader({ galleryId: "72", ids: IDS, at: 1, marked: true });

    answers.readerImageCount = 3;
    await startReader({
      galleryId: "72",
      ids: IDS,
      at: 2,
      marked: true,
    });
    await settle();
    expect(drawn()).toStrictEqual(["/image/802/image"]);
  });
});
