/**
 * Recency-ordered bounded map helpers.
 */
import { describe, expect, it } from "vitest";
import { rememberRecent, touchRecent } from "../../src/utils/lru";

describe("bounded recency maps", () => {
  it("evicts the least recently remembered entry past the limit", () => {
    const map = new Map<string, number>();
    rememberRecent(map, "a", 1, 2);
    rememberRecent(map, "b", 2, 2);
    rememberRecent(map, "c", 3, 2);

    expect([...map.entries()]).toStrictEqual([
      ["b", 2],
      ["c", 3],
    ]);
  });

  it("moves a re-remembered entry to the newest position", () => {
    const map = new Map<string, number>();
    rememberRecent(map, "a", 1, 2);
    rememberRecent(map, "b", 2, 2);
    rememberRecent(map, "a", 10, 2);
    rememberRecent(map, "c", 3, 2);

    expect([...map.entries()]).toStrictEqual([
      ["a", 10],
      ["c", 3],
    ]);
  });

  it("touches an existing entry without changing its value", () => {
    const map = new Map<string, number>();
    rememberRecent(map, "a", 1, 2);
    rememberRecent(map, "b", 2, 2);
    touchRecent(map, "a");
    rememberRecent(map, "c", 3, 2);

    expect([...map.entries()]).toStrictEqual([
      ["a", 1],
      ["c", 3],
    ]);
  });

  it("ignores touching a missing entry", () => {
    const map = new Map<string, number>([["a", 1]]);
    touchRecent(map, "missing");
    expect([...map.entries()]).toStrictEqual([["a", 1]]);
  });
});
