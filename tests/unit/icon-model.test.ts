/**
 * The icons as data: five slots, the two kinds of value a slot may hold, and
 * what a stored map reads back as.
 *
 * Ported from the model block of `tests/sections/12-icons.js`. The renderer —
 * which turns a name into a glyph or an upload into a mask — reads the React
 * element tree, and stays in the old section until the DOM batch.
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_ICONS,
  iconsFromJson,
  iconsToJson,
  isUpload,
  parseChoice,
} from "../../src/features/icons/icon-model";

describe("the five icon slots", () => {
  it("are the mark, the two states of the original text and the two of censorship", () => {
    expect(Object.keys(DEFAULT_ICONS).sort()).toStrictEqual([
      "censored",
      "cooked",
      "mark",
      "raw",
      "uncensored",
    ]);
  });

  it("have the defaults the dialog shows, in the site's spelling", () => {
    expect([
      DEFAULT_ICONS.mark,
      DEFAULT_ICONS.raw,
      DEFAULT_ICONS.cooked,
      DEFAULT_ICONS.censored,
      DEFAULT_ICONS.uncensored,
    ]).toStrictEqual([
      "book-open",
      "font",
      "language",
      "chess-board",
      "regular:square",
    ]);
  });
});

describe("a stored map", () => {
  it("reads absent or unusable as the defaults", () => {
    for (const raw of [null, undefined, "", "{not json", "42", '"x"', "[]"]) {
      expect(
        iconsFromJson(raw),
        `absent or unusable (${JSON.stringify(raw)})`
      ).toStrictEqual(DEFAULT_ICONS);
    }
  });

  it("lets a written slot win, keeps a missing one's default, and ignores foreign keys", () => {
    expect(
      iconsFromJson(
        JSON.stringify({ mark: "", raw: "crow", bogus: "faAngry" })
      ),
      '`""` is a value, not an absence'
    ).toStrictEqual({
      mark: "",
      raw: "crow",
      cooked: "language",
      censored: "chess-board",
      uncensored: "regular:square",
    });
  });

  it("replaces legacy data-URI uploads with the slot default", () => {
    const parsed = iconsFromJson(
      JSON.stringify({
        mark: "data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C/svg%3E",
        raw: "asset:icons/uploaded-a.svg",
      })
    );
    expect(parsed.mark).toBe(DEFAULT_ICONS.mark);
    expect(parsed.raw).toBe("asset:icons/uploaded-a.svg");
  });

  it("writes every slot, so a cleared one round-trips", () => {
    const cleared = { ...DEFAULT_ICONS, raw: "" };
    expect(
      iconsFromJson(iconsToJson(cleared)),
      "a cleared slot must not revert to its default on the way back"
    ).toStrictEqual(cleared);
  });
});

describe("a slot's value", () => {
  it("reads a name, with its style when it has one", () => {
    expect(parseChoice("regular:faSquare")).toStrictEqual({
      style: "regular",
      name: "faSquare",
    });
    expect(parseChoice("faM")).toStrictEqual({ style: "solid", name: "faM" });
    expect(
      parseChoice("data:image/svg+xml;charset=utf-8,%3Csvg%3E"),
      "an upload is not a name"
    ).toBeNull();
    expect(parseChoice(""), "and neither is nothing").toBeNull();
  });

  it("accepts both spellings of a name, since the site and the library differ", () => {
    // The site lists `chess-board`, the library exports `faChessBoard`, and a
    // reader copies whichever they have.
    for (const typed of [
      "chess-board",
      "faChessBoard",
      "fa-chess-board",
      "ChessBoard",
    ]) {
      expect(parseChoice(typed), typed).toStrictEqual({
        style: "solid",
        name: "faChessBoard",
      });
    }
    expect(parseChoice("face-smile")).toStrictEqual({
      style: "solid",
      name: "faFaceSmile",
    });
    expect(parseChoice("regular:square")).toStrictEqual({
      style: "regular",
      name: "faSquare",
    });
  });

  it("tells an asset upload from a name and rejects legacy data URIs", () => {
    expect(isUpload("asset:icons/uploaded-a.svg")).toBe(true);
    expect(
      isUpload("data:image/svg+xml;charset=utf-8,%3Csvg%3E"),
      "legacy data URIs are no longer uploads"
    ).toBe(false);
    expect(isUpload("faM")).toBe(false);
  });
});
