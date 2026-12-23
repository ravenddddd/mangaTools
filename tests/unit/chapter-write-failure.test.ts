// @vitest-environment jsdom
/**
 * A chapter write the server refuses.
 *
 * Ported from `11d2` of `tests/sections/08-card.js`. The rejection reaches
 * whoever asked for the write — the tab says so in the console — and nothing is
 * announced for a write that failed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, mutations } from "./fakes/plugin-api";
import { resetClient, storeOf } from "./fakes/store";
import "../../src/core/mark";
import {
  watchChapters,
  writeChapters as writeReaderChapters,
} from "../../src/features/chapters/chapters-write";
import { pendingValuesOf } from "./fakes/pending";
import { setEditForm } from "../../src/core/mark";
import { writeChapters } from "../../src/core/mark";
import { store } from "../../src/core/store";

const LIST = JSON.stringify({
  v: 1,
  chapters: [{ title: "A", images: ["1"] }],
});

beforeEach(() => {
  resetClient();
  mutations.length = 0;
  answers.failMutations = false;
  vi.restoreAllMocks();
});

function captureErrors(): string[] {
  const errors: string[] = [];
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    errors.push(args.map(String).join(" "));
  });
  return errors;
}

describe("a refused chapter write", () => {
  it("reaches the caller, and says which write it was", async () => {
    answers.failMutations = true;
    const errors = captureErrors();

    await expect(writeChapters("1", LIST)).rejects.toThrow(
      "the write was refused"
    );
    expect(
      errors.some((line) =>
        /could not write this gallery's chapters/.test(line)
      ),
      "and the console says which write it was"
    ).toBe(true);
  });

  it("keeps announcing after a listener throws", async () => {
    const errors = captureErrors();
    const heard: string[] = [];
    const stopBad = watchChapters(() => {
      throw new Error("listener failed");
    });
    const stopGood = watchChapters((galleryId: string) =>
      heard.push(galleryId)
    );

    await writeReaderChapters(
      "1",
      [{ title: "A", pages: ["1"] }],
      [{ id: "1", width: 1000, height: 1500 }]
    );

    expect(heard, "later listeners still hear the change").toStrictEqual(["1"]);
    expect(
      errors.some((line) => /chapter change listener failed/.test(line))
    ).toBe(true);
    stopBad();
    stopGood();
  });

  it("is not announced to the surfaces that draw chapters", async () => {
    answers.failMutations = true;
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const heard: string[] = [];
    const stop = watchChapters((galleryId: string) => heard.push(galleryId));

    await expect(
      writeReaderChapters(
        "1",
        [{ title: "A", pages: ["1"] }],
        [{ id: "1", width: 1000, height: 1500 }]
      )
    ).rejects.toThrow();
    // A gallery opened at some later point would otherwise draw a list the
    // server never heard of.
    expect(heard, "nothing is announced for a write that failed").toStrictEqual(
      []
    );

    stop();
  });
});

describe("what a chapter write leaves for a form", () => {
  it("is not saved as a pending field for a form opened later", async () => {
    answers.failMutations = false;
    await writeChapters("1", LIST);

    expect(
      pendingValuesOf("1"),
      "chapter fields are merged on Save, not pushed into the form"
    ).toStrictEqual({});
  });

  it("does not write into an edit form that is already open", async () => {
    answers.failMutations = false;
    const written: Record<string, unknown>[] = [];
    setEditForm({
      galleryId: "1",
      values: {},
      onChange: (values) => written.push(values as Record<string, unknown>),
    });

    await writeChapters("1", LIST);

    expect(written, "the open form is left untouched").toStrictEqual([]);
    expect(pendingValuesOf("1")).toStrictEqual({});
  });

  it("leaves nothing behind when the write is refused", async () => {
    answers.failMutations = true;
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(writeChapters("1", LIST)).rejects.toThrow();

    // The server never heard it, so a form opened later must not carry it.
    expect(pendingValuesOf("1")).toStrictEqual({});
  });
});

describe("the write itself", () => {
  it("sends the serialised list as a partial, so nothing else is touched", async () => {
    answers.failMutations = false;
    await writeReaderChapters(
      "1",
      [{ title: "A", pages: ["1"] }],
      [{ id: "1", width: 1000, height: 1500 }]
    );

    const write = mutations.find((mutation) =>
      mutation.text.includes("galleryUpdate")
    );
    expect(write, "the quiet mutation is what goes out").toBeTruthy();
    const input = (
      write?.variables as {
        input?: { id?: string; custom_fields?: { partial?: unknown } };
      }
    ).input;
    expect(input?.id).toBe("1");
    expect(input?.custom_fields?.partial).toStrictEqual({
      "plugin.mangaTools.chapters":
        '{"v":1,"chapters":[{"title":"A","files":["1"],"images":["1"]}]}',
    });
  });
});

describe("a failed chapter write's optimistic store entry", () => {
  it("restores the previous chapters when the write is refused", async () => {
    answers.failMutations = true;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const previous = JSON.stringify({
      v: 1,
      chapters: [{ title: "Old", files: ["1"], images: ["1"] }],
    });
    await storeOf([
      {
        id: "1",
        custom_fields: {
          "plugin.mangaTools.manga": "true",
          "plugin.mangaTools.chapters": previous,
        },
      },
    ]);

    await expect(writeChapters("1", LIST)).rejects.toThrow();

    expect(
      store?.get("1")?.["plugin.mangaTools.chapters"],
      "the optimistic list is rolled back"
    ).toBe(previous);
  });
});
