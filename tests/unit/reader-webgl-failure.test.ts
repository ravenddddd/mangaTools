// @vitest-environment jsdom
/**
 * The WebGL mesh path when the browser cannot compile its shaders.
 *
 * Once setup fails, the reader falls back to the 2D canvas and does not create
 * another WebGL context on every later flip.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import {
  layOutFlip,
  press,
  settle,
  stubCanvasContexts,
  startReader,
  type FlipBox,
} from "../support/reader";
import { parseReaderSettings } from "../../src/core/settings/reader";
import { settings } from "../../src/core/settings";

const FLIP_IDS = ["401", "402", "403", "404", "405", "406", "407"];
const LEFT_BOX: FlipBox = { x: 173.5, y: 0, w: 545.5, h: 763 };
const RIGHT_BOX: FlipBox = { x: 721, y: 0, w: 545.5, h: 763 };

let restoreLayout: (() => void) | null = null;

beforeEach(() => {
  resetClient();
  settings.readerSettings = parseReaderSettings(null);
  vi.spyOn(Element.prototype, "animate").mockImplementation(
    () => ({ cancel() {}, finished: Promise.resolve() }) as unknown as Animation
  );
  stubCanvasContexts(() => false, false);
});

afterEach(() => {
  restoreLayout?.();
  restoreLayout = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a failed WebGL setup", () => {
  it("does not retry creating a context on later flips", async () => {
    const world = await startReader({
      galleryId: "97",
      ids: FLIP_IDS,
      at: 2,
      mode: "double",
      profile: { animation: "flip" },
    });
    const view = world.container as HTMLElement;
    restoreLayout = layOutFlip(view, [LEFT_BOX, RIGHT_BOX]);

    press("ArrowRight");
    await settle();
    press("ArrowRight");
    await settle();

    const calls = (
      HTMLCanvasElement.prototype.getContext as unknown as {
        mock: { calls: unknown[][] };
      }
    ).mock.calls.filter((call) => call[0] === "webgl");
    expect(calls.length, "one failed attempt disables the mesh path").toBe(1);
  });
});
