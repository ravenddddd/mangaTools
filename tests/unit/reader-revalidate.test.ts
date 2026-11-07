// @vitest-environment jsdom
/**
 * A cached gallery whose pages change under it.
 *
 * Ported from `tests/reader/17-revalidate.js`. The page list is kept for the
 * session — a gallery is opened and closed again while it is read — and nothing
 * tells this half that an image was deleted on the details page. So a cached
 * gallery is revalidated when it is opened: the count is asked, and the pages are
 * read again only when it disagrees.
 *
 * Asserted on the client's own queries, not only on what is drawn: a cached list
 * and a re-read list agree on the pages that are left, so a drawing assertion
 * alone cannot tell "read again" from "never asked".
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, queries } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { drawn, settle, startReader } from "../support/reader";

const USED = ["801", "802", "803"];

/** The reader's full gallery reads — the ones asked with a sort, not the count */
const reads = () =>
  queries.filter(
    (query) =>
      query.text.includes("MangaReaderGallery") &&
      query.variables !== null &&
      query.variables !== undefined &&
      "sort" in (query.variables as Record<string, unknown>)
  );
/** The revalidation's count questions */
const counts = () =>
  queries.filter((query) => query.text.includes("image_count"));

beforeEach(() => {
  resetClient();
  answers.readerImageCount = null;
});

describe("a cached gallery", () => {
  it("is read again when its count has moved", async () => {
    await startReader({ galleryId: "71", ids: USED, at: 3, marked: true });
    expect(
      drawn(),
      "the first opening draws the page it was opened on"
    ).toStrictEqual(["/image/803/image"]);

    // A page is deleted on the details page, and the gallery opened again on the
    // page that used to be last: the count disagrees, so the list is read again.
    answers.readerImageCount = 2;
    const beforeReads = reads().length;
    const beforeCounts = counts().length;

    const second = await startReader({
      galleryId: "71",
      ids: ["801", "802"],
      at: 2,
      marked: true,
    });
    await settle();

    expect(counts().length - beforeCounts, "the count is asked").toBe(1);
    const reread = reads().slice(beforeReads);
    expect(reread.length, "and the list is read again").toBe(1);
    expect(
      reread[0].variables,
      "in path order, which is the order the reader counts in"
    ).toMatchObject({ sort: "path" });

    // The page on show is one that survived, so the reader stays on it; what the
    // re-read changes is what the list behind it holds.
    void second;
    await settle(200);
    expect(drawn(), "the page that is still there").toStrictEqual([
      "/image/802/image",
    ]);
  });

  it("is not read again when the count agrees", async () => {
    await startReader({ galleryId: "72", ids: USED, at: 1, marked: true });

    answers.readerImageCount = 3;
    const beforeReads = reads().length;
    const beforeCounts = counts().length;

    const second = await startReader({
      galleryId: "72",
      ids: USED,
      at: 2,
      marked: true,
    });
    await settle();

    expect(counts().length - beforeCounts, "the count is still asked").toBe(1);
    expect(reads().length - beforeReads, "but the list is not read again").toBe(
      0
    );
    expect(second.drawn).toStrictEqual(["/image/802/image"]);
  });
});
