// @vitest-environment jsdom
/**
 * The store following Stash's own writes.
 *
 * Ported from the refresh blocks of `tests/sections/09-bulk.js` and
 * `tests/sections/11-shops.js`. The store is filled by the plugin's own query,
 * not by the cache Stash's values come from, so a save made through Stash's own
 * forms is invisible to it unless the client's mutation wrapper asks again.
 *
 * The wrapper is installed by `start()`, once, so this file starts the tools half
 * for real — the same thing the entry does on a page.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import {
  answers,
  countQueries,
  eventListeners,
  mutations,
} from "./fakes/plugin-api";
import { resetClient, storeOf } from "./fakes/store";
import { emitRoute, subscribe } from "../../src/core/store/events";
import { watchStore } from "../../src/core/store/store-bridge";
import {
  refreshAfterWrite,
  start,
  stashClient,
  store,
  writeStoreOptimistically,
} from "../../src/core/store";
import { MANGA_FIELD_NAME } from "../../src/core/fields";
import { recordPendingFields } from "../../src/core/fields/pending-fields";
import { pendingValuesOf } from "./fakes/pending";

const reads = () => countQueries("findGalleries");

/** Lets a deferred refresh land */
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

/** Sends a mutation through the client the plugin wrapped */
async function mutate(
  name: string,
  input: Record<string, unknown> = { id: "1" }
): Promise<void> {
  await (
    stashClient() as {
      mutate: (options: unknown) => Promise<unknown>;
    }
  ).mutate({
    mutation: { definitions: [{ name: { value: name } }] },
    variables: { input },
  });
  await settle();
}

/** The `custom_fields.full` map the last fake mutation was sent with */
const sentFull = () =>
  (
    mutations[0]?.variables as {
      input?: { custom_fields?: { full?: Record<string, string> } };
    }
  )?.input?.custom_fields?.full;

let onLocation: ((event: unknown) => void) | null = null;

beforeAll(() => {
  start();
  onLocation = eventListeners["stash:location"]?.[0] ?? null;
});

/** Fires Stash's location event for one pathname. */
function fireLocation(pathname: string): void {
  onLocation?.({ detail: { data: { location: { pathname } } } });
}

beforeEach(() => {
  resetClient();
});

describe("a mutation Stash made itself", () => {
  it("asks the store for its galleries again when a gallery was saved", async () => {
    await settle();
    const before = reads();

    await mutate("GalleryUpdate", { id: "1", custom_fields: { full: {} } });

    expect(
      reads(),
      "the badges, the details block and the shop row all read this store"
    ).toBeGreaterThan(before);
  });

  it("does not refetch for rating or organized edits that leave fields alone", async () => {
    await settle();
    const before = reads();

    await mutate("GalleryUpdate", { id: "1", rating100: 80 });
    await mutate("GalleryUpdate", { id: "1", organized: true });

    expect(reads(), "neither field is stored by this plugin").toBe(before);
  });

  it("refetches when a GalleryUpdate changes urls", async () => {
    await settle();
    const before = reads();

    await mutate("GalleryUpdate", { id: "1", urls: ["https://shop.test/1"] });

    expect(reads()).toBeGreaterThan(before);
  });

  it("does not refetch for a write that cannot change the map", async () => {
    await settle();
    const before = reads();

    await mutate("ImageUpdate");
    await mutate("TagUpdate");

    expect(reads(), "a renamed image changes no gallery's custom fields").toBe(
      before
    );
  });

  it("redraws route subscribers without announcing a store change", () => {
    let redraws = 0;
    let storeChanges = 0;
    const stopSubscribing = subscribe(() => {
      redraws += 1;
    });
    const stopWatching = watchStore(() => {
      storeChanges += 1;
    });
    emitRoute();
    stopSubscribing();
    stopWatching();

    expect(redraws).toBe(1);
    expect(storeChanges, "a location update is not gallery data").toBe(0);
  });

  it("merges the latest chapter field into a GalleryUpdate full save", async () => {
    const chapters = JSON.stringify({
      v: 1,
      chapters: [{ title: "New", files: ["1"], images: ["1"] }],
    });
    await storeOf([
      {
        id: "99",
        custom_fields: {
          "plugin.mangaTools.manga": "true",
          "plugin.mangaTools.chapters": chapters,
        },
      },
    ]);
    mutations.length = 0;

    await mutate("GalleryUpdate", {
      id: "99",
      custom_fields: {
        full: {
          "plugin.mangaTools.chapters": "old",
          "something.else": "keep",
        },
      },
    });

    expect(sentFull()).toStrictEqual({
      "plugin.mangaTools.chapters": chapters,
      "something.else": "keep",
    });
  });

  it("merges pending quiet fields into a GalleryUpdate full save and settles them", async () => {
    recordPendingFields("98", { [MANGA_FIELD_NAME]: "true" });
    mutations.length = 0;

    await mutate("GalleryUpdate", {
      id: "98",
      custom_fields: {
        full: { "something.else": "keep" },
      },
    });

    expect(sentFull()).toStrictEqual({
      [MANGA_FIELD_NAME]: "true",
      "something.else": "keep",
    });
    expect(
      pendingValuesOf("98"),
      "a successful save settles the quiet write"
    ).toStrictEqual({});
  });

  it("does not reintroduce a chapter field the store no longer has", async () => {
    await storeOf([
      { id: "99", custom_fields: { "plugin.mangaTools.manga": "true" } },
    ]);
    mutations.length = 0;

    await mutate("GalleryUpdate", {
      id: "99",
      custom_fields: {
        full: {
          "plugin.mangaTools.chapters": "stale",
          "something.else": "keep",
        },
      },
    });

    expect(sentFull()).toStrictEqual({ "something.else": "keep" });
  });

  it("does not announce the store when a refetch returns the same galleries", async () => {
    await settle();
    answers.galleries = [
      {
        id: "1",
        custom_fields: { "plugin.mangaTools.manga": "yes" },
        urls: ["https://example.com/one"],
      },
    ];
    refreshAfterWrite();
    for (let attempt = 0; attempt < 100; attempt++) {
      if (store?.has("1")) break;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(store?.has("1"), "the store was filled before the refresh").toBe(
      true
    );

    let storeChanges = 0;
    const stopWatching = watchStore(() => {
      storeChanges += 1;
    });
    const before = reads();
    refreshAfterWrite();
    await settle();
    stopWatching();

    expect(reads(), "the refresh asked the library again").toBeGreaterThan(
      before
    );
    expect(storeChanges, "the same galleries are not a change").toBe(0);
  });

  it("discards a refresh that started before an optimistic write", async () => {
    const fields = {
      "plugin.mangaTools.manga": "true",
      "plugin.mangaTools.language": "ja",
    };
    await storeOf([{ id: "1", custom_fields: fields }]);
    const client = stashClient() as {
      query: (options: unknown) => Promise<unknown>;
    };
    const resolvers: Array<(value: unknown) => void> = [];
    const spy = vi.spyOn(client, "query").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        })
    );
    try {
      refreshAfterWrite();
      expect(resolvers).toHaveLength(1);
      const settleWrite = writeStoreOptimistically("1", {
        ...fields,
        "plugin.mangaTools.language": "fr",
      });
      resolvers[0]({
        data: {
          findGalleries: {
            galleries: [
              {
                id: "1",
                custom_fields: fields,
                urls: [],
              },
            ],
          },
        },
      });
      await settle();
      expect(
        store?.get("1")?.["plugin.mangaTools.language"],
        "the stale answer does not replace the optimistic value"
      ).toBe("fr");
      settleWrite(true);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("location events", () => {
  it("refreshes the store and settings only when the pathname changes", async () => {
    await settle();
    const beforeReads = reads();
    const beforeSettings = countQueries("MangaToolsSettings");

    fireLocation(window.location.pathname);
    expect(reads(), "the same pathname is not a navigation").toBe(beforeReads);
    expect(countQueries("MangaToolsSettings")).toBe(beforeSettings);

    fireLocation("/galleries/99");
    await settle();

    expect(reads()).toBeGreaterThan(beforeReads);
    expect(countQueries("MangaToolsSettings")).toBeGreaterThan(beforeSettings);
  });
});
