// @vitest-environment jsdom
/**
 * The icon renderer: a name becomes Stash's own Icon, an uploaded SVG becomes a
 * mask, and an empty slot becomes nothing.
 *
 * Ported from the renderer block of `tests/sections/12-icons.js`. It calls the
 * components directly and reads the React element tree they return — no mount,
 * which is why this is the first file with a real React: the tree is what the
 * old stub could show and a real element object shows the same way.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { IconView, SlotIcon } from "../../src/features/icons/icons";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import { settings } from "../../src/core/settings";

/** A React element, as much of one as these assertions read */
interface Element {
  type: unknown;
  props: Record<string, unknown>;
}

const SOLID = "solid-font";
const REGULAR = "regular-square";

/** Walks the element tree, calling function components to see their output */
function find(
  node: unknown,
  pred: (element: Element) => boolean
): Element | null {
  if (node === null || node === undefined) return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, pred);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof node !== "object") return null;

  const element = node as Element;
  if (typeof element.type === "function") {
    return find(
      (element.type as (props: unknown) => unknown)(element.props),
      pred
    );
  }
  if (pred(element)) return element;
  return find(element.props?.children, pred);
}

const api = (window as unknown as { PluginApi: Record<string, unknown> })
  .PluginApi;

let previousIcons: typeof settings.icons;

beforeEach(() => {
  previousIcons = settings.icons;
  api.components = { Icon: "Icon" };
  api.libraries = {
    FontAwesomeSolid: { faFont: SOLID, faM: "mark-font" },
    FontAwesomeRegular: { faSquare: REGULAR },
  };
});

afterEach(() => {
  settings.icons = previousIcons;
});

describe("a value is drawn as a glyph, a mask, or nothing", () => {
  it("draws a solid name with the solid definition", () => {
    settings.icons = { ...DEFAULT_ICONS, mark: "faFont" };
    const glyph = find(SlotIcon({ slot: "mark" }), (n) => n.type === "Icon");
    expect(glyph?.props.icon).toBe(SOLID);
  });

  it("draws a regular: name with the outlined definition", () => {
    settings.icons = { ...DEFAULT_ICONS, mark: "regular:faSquare" };
    const glyph = find(SlotIcon({ slot: "mark" }), (n) => n.type === "Icon");
    expect(glyph?.props.icon, "the prefix chooses the library").toBe(REGULAR);
  });

  it("draws an upload as a mask inside the same wrapper as a glyph", () => {
    const upload = "data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C/svg%3E";
    settings.icons = { ...DEFAULT_ICONS, mark: upload };
    const uploadWrapper = find(
      SlotIcon({ slot: "mark", className: "manga-tools-manga-icon" }),
      (n) => n.type === "span"
    );
    settings.icons = { ...DEFAULT_ICONS, mark: "faFont" };
    const glyphWrapper = find(
      SlotIcon({ slot: "mark", className: "manga-tools-manga-icon" }),
      (n) => n.type === "span"
    );
    expect(uploadWrapper?.props.className).toBe(glyphWrapper?.props.className);
    expect(uploadWrapper?.props.className).toBe(
      "manga-tools-slot-icon manga-tools-manga-icon"
    );
    const mask = find(uploadWrapper?.props.children, (n) => n.type === "svg");
    if (!mask) throw new Error("an upload is drawn as an svg");
    expect(mask.props.className).toBe("svg-inline--fa fa-icon is-mask");
    expect(
      (mask.props.style as { [key: string]: string })["--manga-tools-icon"]
    ).toBe(`url("${upload}")`);
  });

  it("draws nothing at all for an empty slot", () => {
    expect(
      IconView({ value: "" }),
      "the renderer answers null rather than a placeholder"
    ).toBeNull();
  });

  it("puts the slot's default back when a stored name is missing", () => {
    // A name this Stash does not have falls back to the slot's default rather
    // than disappearing; `""` is the reader's own choice and stays empty.
    settings.icons = { ...DEFAULT_ICONS, mark: "not-a-real-icon" };
    const glyph = find(SlotIcon({ slot: "mark" }), (n) => n.type === "Icon");
    expect(glyph, "the default the slot is supposed to look like").toBeTruthy();

    settings.icons = { ...DEFAULT_ICONS, mark: "" };
    expect(find(SlotIcon({ slot: "mark" }), () => true)).toBeNull();
  });
});
