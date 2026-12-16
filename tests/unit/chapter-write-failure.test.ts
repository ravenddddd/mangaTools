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
import { resetClient } from "./fakes/store";
import "../../src/core/mark";
import {
  watchChapters,
  writeChapters as writeReaderChapters,
} from "../../src/features/chapters/chapters-write";
import { setEditForm, takePendingFields } from "../../src/core/mark";
import { writeChapters } from "../../src/core/mark";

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

describe("a refused chapter write", () => {
  it("reaches the caller, and says which write it was", async () => {
    answers.failMutations = true;
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    });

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
  it("is remembered for a form opened after the write", async () => {
    answers.failMutations = false;
    await writeChapters("1", LIST);

    // A form opened later is built from the cache this write leaves alone, so the
    // value it missed is handed to it — once.
    expect(takePendingFields("1")).toStrictEqual({
      "plugin.mangaTools.chapters": LIST,
    });
    expect(
      takePendingFields("1"),
      "taken rather than read: a second form must not get it again"
    ).toBeNull();
  });

  it("is written straight into a form that is already open", async () => {
    answers.failMutations = false;
    const written: Record<string, unknown>[] = [];
    setEditForm({
      galleryId: "1",
      values: {},
      onChange: (values) => written.push(values as Record<string, unknown>),
    });

    await writeChapters("1", LIST);

    expect(written.length, "the open form is told").toBe(1);
    expect(written[0]["plugin.mangaTools.chapters"]).toBe(LIST);
    expect(
      takePendingFields("1"),
      "and nothing is left over for the next form"
    ).toBeNull();
  });

  it("leaves nothing behind when the write is refused", async () => {
    answers.failMutations = true;
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(writeChapters("1", LIST)).rejects.toThrow();

    // The server never heard it, so a form opened later must not carry it.
    expect(takePendingFields("1")).toBeNull();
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
