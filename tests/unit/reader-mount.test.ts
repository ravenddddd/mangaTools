// @vitest-environment jsdom
/**
 * Reader React roots when Stash does not hand out ReactDOMClient.
 *
 * The mounts must report the failure once and leave the lightbox untouched: inserting a
 * host before mounting would make the observer run again and insert another one.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { ensureChrome } from "../../src/features/lightbox/chrome/chrome";
import {
  ensureProgress,
  type ProgressState,
} from "../../src/features/lightbox/chrome/progress";
import type { ChromeState } from "../../src/features/lightbox/chrome/types";
import { buildLightbox } from "../support/reader";
import { renderStage } from "../../src/features/lightbox/stage";
import { DEFAULT_SETTINGS } from "../../src/features/lightbox/settings";

const api = window.PluginApi as { ReactDOMClient?: unknown };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("reader roots without ReactDOMClient", () => {
  it("reports each unavailable mount once and inserts nothing", () => {
    const saved = api.ReactDOMClient;
    api.ReactDOMClient = undefined;
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const lightbox = buildLightbox().lightbox;

      const chrome: ChromeState = {
        number: 1,
        total: 5,
        chapter: null,
        placed: [],
        settings: { ...DEFAULT_SETTINGS },
        zoomed: false,
        handlers: {
          onChapter() {},
          onSetting() {},
          onOffset() {},
          onResetZoom() {},
          onClose() {},
        },
      };
      expect(ensureChrome(lightbox, chrome)).toBeNull();
      expect(ensureChrome(lightbox, chrome)).toBeNull();
      expect(lightbox.querySelector(".manga-reader-chrome")).toBeNull();

      const progress: ProgressState = {
        at: 0,
        vertical: false,
        rtl: false,
        relaid: false,
        total: 5,
        idleMs: 2000,
        width: 800,
        chapters: [],
        chapterNameAt: () => "",
        handlers: { onSeek() {} },
      };
      expect(ensureProgress(lightbox, progress)).toBeNull();
      expect(ensureProgress(lightbox, progress)).toBeNull();
      expect(lightbox.querySelector(".manga-reader-progress")).toBeNull();

      const display = lightbox.querySelector(
        ".Lightbox-display"
      ) as HTMLElement;
      const before = display.childElementCount;
      renderStage(display, {
        kind: "screen",
        pages: [{ url: "/image/1/image", alt: "1" }],
      });
      renderStage(display, {
        kind: "screen",
        pages: [{ url: "/image/1/image", alt: "1" }],
      });
      expect(display.childElementCount).toBe(before);

      expect(errors).toHaveBeenCalledTimes(3);
      lightbox.remove();
    } finally {
      api.ReactDOMClient = saved;
    }
  });
});
