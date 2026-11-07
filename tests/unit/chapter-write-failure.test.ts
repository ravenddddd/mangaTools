// @vitest-environment jsdom
/**
 * A chapter write the server refuses.
 *
 * Ported from `11d2` of `tests/sections/08-card.js`. The rejection reaches
 * whoever asked for the write — the tab says so in the console, the importer
 * counts it and carries on — and nothing is announced for a write that failed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { NS } from "../../src/core/languages";
import "../../src/core/mark";
import {
  watchChapters,
  writeChapters as writeReaderChapters,
} from "../../src/chapters/chapters-edit";

const LIST = JSON.stringify({
  v: 1,
  chapters: [{ title: "A", images: ["1"] }],
});

beforeEach(() => {
  resetClient();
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

    await expect(NS.writeChapters("1", LIST)).rejects.toThrow(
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
      writeReaderChapters("1", [{ title: "A", images: ["1"] }])
    ).rejects.toThrow();
    // A gallery opened at some later point would otherwise draw a list the
    // server never heard of.
    expect(heard, "nothing is announced for a write that failed").toStrictEqual(
      []
    );

    stop();
  });
});
