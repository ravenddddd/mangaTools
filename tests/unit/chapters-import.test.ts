// @vitest-environment jsdom
/**
 * Importing Stash's chapter rows into this plugin's own field.
 *
 * Ported from the import block of `tests/reader/15-chapters-tab.js` and
 * `08-card.js`. The tab does it one gallery at a time; this is the same move for a
 * whole library — one plan, then one write per gallery that actually has rows.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, mutations } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import "../../src/core/fields";
import "../../src/core/mark";
import {
  CHAPTERS_QUERY_TEXT,
  planChapterImports,
  runChapterImports,
} from "../../src/features/chapters/chapters-import";

const CHAPTERS_FIELD = "plugin.mangaTools.chapters";

beforeEach(() => {
  resetClient();
  mutations.length = 0;
  // Two marked galleries: one on Stash's rows alone, one with a list of this
  // plugin's own.
  answers.galleries = [
    {
      id: "1",
      custom_fields: { "plugin.mangaTools.manga": "true" },
      chapters: [{ title: "A", image_index: 1 }],
    },
    {
      id: "2",
      custom_fields: {
        "plugin.mangaTools.manga": "true",
        [CHAPTERS_FIELD]: JSON.stringify({
          v: 1,
          chapters: [{ title: "own", images: ["801"] }],
        }),
      },
      // A gallery with rows on both sides is the one a re-import would overwrite —
      // it is "owned", and a run leaves it out unless it is asked for.
      chapters: [{ title: "B", image_index: 1 }],
    },
  ];
  answers.readerGallery = {
    id: "1",
    pages: [{ id: "801" }, { id: "802" }],
  };
});

describe("importing Stash's chapters", () => {
  it("plans the galleries with rows and no list, and only those", async () => {
    const plan = await planChapterImports();
    expect(plan.toImport, "the one on Stash's rows alone").toStrictEqual(["1"]);
    expect(
      plan.owned,
      "the one that already has a list of this plugin's is left alone"
    ).toStrictEqual(["2"]);
    expect(plan.considered).toBe(2);
  });

  it("writes the translation of Stash's rows into the plugin's field", async () => {
    const run = await runChapterImports(await planChapterImports());

    expect(run.written).toStrictEqual(["1"]);
    const write = mutations.find((mutation) =>
      mutation.text.includes("galleryUpdate")
    );
    const partial = (
      write?.variables as {
        input?: { custom_fields?: { partial?: Record<string, string> } };
      }
    ).input?.custom_fields?.partial;
    expect(partial?.[CHAPTERS_FIELD], "a name and the images it holds").toBe(
      JSON.stringify({
        v: 1,
        chapters: [{ title: "A", images: ["801", "802"] }],
      })
    );
  });
});

describe("the query the plan asks with", () => {
  it("is pinned to the shape a real Stash accepts", () => {
    // The fake client answers whatever it is asked, so a query a real Stash
    // *rejects* passes every other test here — and the first version of this one
    // did. The criterion is a list of objects each carrying a `field`, and
    // `value` is a list of `Any`, which is why the mark is declared `Any` rather
    // than `String!`. An edit that fails this is the reminder to run the new
    // query against something that can refuse it.
    expect(
      /custom_fields: \[\{ field: \$field, modifier: EQUALS, value: \[\$mark\] \}\]/.test(
        CHAPTERS_QUERY_TEXT
      ),
      CHAPTERS_QUERY_TEXT
    ).toBe(true);
    expect(
      /\$field: String!, \$mark: Any!, \$perPage: Int!/.test(
        CHAPTERS_QUERY_TEXT
      ),
      "each variable declared as the position it is used in expects"
    ).toBe(true);
  });
});
