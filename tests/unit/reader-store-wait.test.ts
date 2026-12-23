// @vitest-environment jsdom
/**
 * The reader's image-to-gallery lookup while the store has not answered yet.
 *
 * The server's gallery list is cached as-is; which gallery is marked is checked
 * against the current store on each read, so a late store answer takes effect
 * without another lookup.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, queries } from "./fakes/plugin-api";
import { resetClient, storeOf } from "./fakes/store";
import { container, drawn, settle, startReader } from "../support/reader";
import { MANGA_FIELD_NAME } from "../../src/core/fields";
import { reader } from "../../src/features/lightbox/reader-state";

const MANGA = { [MANGA_FIELD_NAME]: "true" };

const lookups = () =>
  queries.filter((query) => query.text.includes("MangaReaderImageGalleries"))
    .length;

beforeEach(() => {
  document.body.innerHTML = "";
  resetClient();
  vi.restoreAllMocks();
  reader.galleriesOfImage = new Map();
  reader.imageWaiters = {};
});

describe("an image lookup while the store is not up to date", () => {
  it("takes over once the store marks one of the image's galleries", async () => {
    answers.imageGalleries = { "301": ["55"] };
    const before = lookups();
    const world = await startReader({
      galleryId: "55",
      path: "/scenes/1",
      ids: ["301", "302"],
      marked: false,
    });

    expect(
      world.container,
      "nothing is drawn while the store has no answer"
    ).toBeNull();
    expect(reader.galleriesOfImage.get("301")).toStrictEqual(["55"]);
    expect(lookups() - before).toBe(1);

    await storeOf([{ id: "55", custom_fields: MANGA }]);
    await settle();

    expect(
      container(),
      "the reader takes over when the store marks the gallery"
    ).toBeTruthy();
    expect(drawn()[0]).toBe("/image/301/image");
    expect(
      lookups() - before,
      "the cached gallery list is re-checked without another lookup"
    ).toBe(1);
  });

  it.each([
    ["/images", "nothing is drawn over the global image list"],
    ["/galleries/55/add", "the add candidates stay Stash's"],
  ])("leaves %s image-list lightbox to Stash", async (path, why) => {
    answers.imageGalleries = { "301": ["55"] };
    await storeOf([{ id: "55", custom_fields: MANGA }]);
    const before = lookups();

    const world = await startReader({
      galleryId: "55",
      path,
      ids: ["301"],
      marked: false,
    });

    expect(world.container, why).toBeNull();
    expect(lookups() - before, "no gallery lookup is made").toBe(0);
    expect(reader.galleriesOfImage.has("301")).toBe(false);
  });

  it("picks up a gallery marked after the image lookup was cached", async () => {
    await storeOf([{ id: "66", custom_fields: MANGA }]);
    answers.imageGalleries = { "302": ["56"] };
    const before = lookups();
    const world = await startReader({
      galleryId: "56",
      path: "/scenes/2",
      ids: ["302"],
      marked: false,
    });

    expect(world.container).toBeNull();
    expect(reader.galleriesOfImage.get("302")).toStrictEqual(["56"]);
    expect(lookups() - before).toBe(1);

    await storeOf([{ id: "56", custom_fields: MANGA }]);
    await settle();

    expect(
      container(),
      "the cached list now has a marked gallery"
    ).toBeTruthy();
    expect(drawn()[0]).toBe("/image/302/image");
    expect(
      lookups() - before,
      "no second lookup is needed after the store changes"
    ).toBe(1);
  });
});
