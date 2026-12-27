/**
 * What the reader remembers, read back defensively.
 *
 * Ported from the settings block of `tests/reader/01-pairing.js`. The shape is
 * one table of sets — a set per way of reading — with the mode at the top, so
 * what is worth pinning is that only the set for the mode in hand is read, and
 * that anything of the wrong type falls back to that mode's default rather than
 * being guessed at.
 */
import { describe, expect, it } from "vitest";
import {
  ANIMATION_MAX_MS,
  ANIMATION_MIN_MS,
  DEFAULT_DURATION,
  DEFAULT_SETTINGS,
  defaultProfile,
  parseReaderSettings,
  PROGRESS_HOLD_MS,
  PROGRESS_IDLE_MAX_MS,
  PROGRESS_IDLE_MS,
  PROGRESS_NEVER,
} from "../../src/core/settings/reader";

const MODES = ["single", "double", "scroll"] as const;

/** A raw stored value, parsed and narrowed to the active mode */
const parseSettings = (raw: string | null) => {
  const stored = parseReaderSettings(raw);
  return {
    readingMode: stored.readingMode,
    ...stored.profiles[stored.readingMode],
  };
};

/** A stored settings string, with the sets filled from the declared defaults */
const storedSettings = ({
  readingMode = "single",
  profiles = {},
}: {
  readingMode?: string;
  profiles?: { [mode: string]: Record<string, unknown> };
} = {}): string => {
  const sets: { [mode: string]: Record<string, unknown> } = {};
  for (const mode of MODES) {
    sets[mode] = { ...defaultProfile(mode), ...(profiles[mode] || {}) };
  }
  return JSON.stringify({ readingMode, profiles: sets });
};

/** The settings a stored set reads back to */
const at = (profile: Record<string, unknown>, mode = "single") =>
  parseSettings(
    storedSettings({ readingMode: mode, profiles: { [mode]: profile } })
  );

describe("settings are parsed defensively", () => {
  it("reads nothing at all as the defaults", () => {
    expect(parseSettings(null)).toStrictEqual(DEFAULT_SETTINGS);
    expect(parseSettings("not json")).toStrictEqual(DEFAULT_SETTINGS);
  });

  it("reads the set for the mode in hand", () => {
    // The whole of what a section writes is one set per way of reading: the same
    // object read in two modes is two different sets of settings.
    expect([
      parseSettings(storedSettings()).wheel,
      parseSettings(storedSettings({ readingMode: "scroll" })).wheel,
    ]).toStrictEqual([
      { plain: "turn", shift: "scroll", ctrl: "zoom" },
      { plain: "scroll", shift: "turn", ctrl: "zoom" },
    ]);

    expect(
      parseSettings(
        storedSettings({ profiles: { double: { coverAlone: false } } })
      ),
      "the set that is not the one in hand is not read"
    ).toStrictEqual(DEFAULT_SETTINGS);
    expect(
      parseSettings(
        storedSettings({
          readingMode: "double",
          profiles: { double: { coverAlone: false } },
        })
      ).coverAlone,
      "while the mode's own set is the one that was written"
    ).toBe(false);
  });

  it("falls back per field, so a set can grow", () => {
    expect(at({ coverAlone: false }, "double").coverAlone).toBe(false);
    expect(at({ animation: "none" }).animation).toBe("none");
    expect(
      at({ animation: "none" }, "double").coverAlone,
      "a field the stored set does not mention is its default"
    ).toBe(true);
    expect(
      at({ coverAlone: "yes" }, "double").coverAlone,
      "while a value of the wrong type is not a setting at all"
    ).toBe(true);
    expect(
      at({ animation: "sideways" }).animation,
      "an animation this build does not know falls back to the default"
    ).toBe("fade");
  });

  it("keeps each mode's fields to itself", () => {
    expect(at({ coverAlone: false }, "single").coverAlone).toBeUndefined();
    expect(at({ coverAlone: false }, "scroll").coverAlone).toBeUndefined();
    expect(at({ direction: "ltr" }, "scroll").direction).toBeUndefined();
    expect(at({ animation: "fade" }, "scroll").animation).toBeUndefined();
    expect(
      at({ duration: { fade: 500, slide: 500, flip: 500 } }, "scroll").duration
    ).toBeUndefined();
    expect(at({ fitMode: "width" }, "single").fitMode).toBe("width");
    expect(at({ direction: "ltr" }, "double").direction).toBe("ltr");
  });

  it("reads the fit mode and scale up for single pages and scroll", () => {
    for (const mode of ["single", "scroll"] as const) {
      expect(at({}, mode).fitMode).toBe("screen");
      expect(at({}, mode).scaleUp).toBe(false);
      expect(at({ fitMode: "width", scaleUp: true }, mode).fitMode).toBe(
        "width"
      );
      expect(at({ fitMode: "width", scaleUp: true }, mode).scaleUp).toBe(true);
      expect(at({ fitMode: "sideways" }, mode).fitMode).toBe("screen");
      expect(at({ scaleUp: "yes" }, mode).scaleUp).toBe(false);
    }
    expect(
      at({ fitMode: "width", scaleUp: true }, "double").fitMode,
      "double pages ignore the fit fields"
    ).toBeUndefined();
    expect(at({ fitMode: "width", scaleUp: true }, "double").scaleUp).toBe(
      undefined
    );
  });

  it("reads only one of the three modes, and no other value", () => {
    expect(
      parseSettings(storedSettings({ readingMode: "scroll" })).readingMode
    ).toBe("scroll");
    expect(
      parseSettings(storedSettings({ readingMode: "double" })).readingMode
    ).toBe("double");
    expect(
      parseSettings('{"readingMode":"scroll"}').readingMode,
      "the mode is at the top of the object, where it has always been"
    ).toBe("scroll");
    expect(
      parseSettings(storedSettings({ readingMode: "sideways" })).readingMode,
      "a mode this build has never heard of is the default"
    ).toBe("single");
  });

  it("does not migrate the old flat shape", () => {
    // The shape this build wrote until the table of sets arrived: the settings
    // themselves at the top. A library with one reads as the defaults, not as a
    // mixture of the two.
    const legacy = parseSettings(
      JSON.stringify({
        readingMode: "double",
        coverAlone: false,
        fade: false,
      })
    );
    expect(legacy, "…and nothing else of it is read").toStrictEqual({
      readingMode: "double",
      ...defaultProfile("double"),
    });
  });

  it("reads the reading direction, falling back to left-to-right", () => {
    expect(at({}).direction).toBe("ltr");
    expect(at({ direction: "rtl" }).direction).toBe("rtl");
    expect(at({ direction: "sideways" }).direction).toBe("ltr");
  });

  it("reads the page arrows switch", () => {
    expect(at({}).showArrows).toBe(true);
    expect(at({ showArrows: false }, "scroll").showArrows).toBe(false);
    expect(at({ showArrows: "no" }, "double").showArrows).toBe(true);
  });

  it("reads the pause-on-interaction switch for every mode", () => {
    for (const mode of MODES) {
      expect(at({}, mode).pauseOnInteraction).toBe(true);
      expect(at({ pauseOnInteraction: false }, mode).pauseOnInteraction).toBe(
        false
      );
      expect(at({ pauseOnInteraction: "no" }, mode).pauseOnInteraction).toBe(
        true
      );
    }
  });

  it("reads the auto-play interval and scroll speed for their own modes", () => {
    for (const mode of ["single", "double"] as const) {
      expect(at({}, mode).autoPlayIntervalMs).toBe(5000);
      expect(at({ autoPlayIntervalMs: 12000 }, mode).autoPlayIntervalMs).toBe(
        12000
      );
      expect(at({ autoPlayIntervalMs: 10 }, mode).autoPlayIntervalMs).toBe(
        1000
      );
      expect(at({ autoPlayIntervalMs: 999999 }, mode).autoPlayIntervalMs).toBe(
        60000
      );
      expect(at({ autoPlayIntervalMs: "long" }, mode).autoPlayIntervalMs).toBe(
        5000
      );
      expect(
        at({ autoScrollSpeed: 120 }, mode).autoScrollSpeed
      ).toBeUndefined();
    }

    expect(at({}, "scroll").autoScrollSpeed).toBe(60);
    expect(at({ autoScrollSpeed: 120 }, "scroll").autoScrollSpeed).toBe(120);
    expect(at({ autoScrollSpeed: 1 }, "scroll").autoScrollSpeed).toBe(10);
    expect(at({ autoScrollSpeed: 999 }, "scroll").autoScrollSpeed).toBe(500);
    expect(at({ autoScrollSpeed: "fast" }, "scroll").autoScrollSpeed).toBe(60);
    expect(
      at({ autoPlayIntervalMs: 12000 }, "scroll").autoPlayIntervalMs
    ).toBeUndefined();
  });

  it("reads the header and footer modes, each on its own", () => {
    expect(at({}).headerMode).toBe("always");
    expect(at({}).footerMode).toBe("always");
    expect(at({ headerMode: "reserve", footerMode: "hidden" }).headerMode).toBe(
      "reserve"
    );
    expect(at({ headerMode: "reserve", footerMode: "hidden" }).footerMode).toBe(
      "hidden"
    );
    expect(
      at({ headerMode: "hidden" }).headerMode,
      "the header has no completely-hidden mode"
    ).toBe("always");
    expect(at({ headerMode: "sideways" }).headerMode).toBe("always");
    expect(at({ footerMode: "overlay" }, "scroll").footerMode).toBe("overlay");
  });

  it("checks each wheel chord on its own", () => {
    const wheel = (
      bindings: Record<string, string>,
      inMode: "single" | "double" | "scroll" = "single"
    ) =>
      parseSettings(
        storedSettings({
          readingMode: inMode,
          profiles: { [inMode]: { wheel: bindings } },
        })
      ).wheel;

    expect(wheel({ plain: "zoom", shift: "off", ctrl: "turn" })).toStrictEqual({
      plain: "zoom",
      shift: "off",
      ctrl: "turn",
    });
    expect(
      wheel({ plain: "sideways" }),
      "one bad chord does not cost the other two their defaults"
    ).toStrictEqual({ plain: "turn", shift: "scroll", ctrl: "zoom" });
    expect(
      wheel({}, "scroll"),
      "and the default is the one for the way of reading in hand"
    ).toStrictEqual({ plain: "scroll", shift: "turn", ctrl: "zoom" });
  });

  it("reads each animation duration separately and clamps it", () => {
    expect(at({}).duration).toStrictEqual(DEFAULT_DURATION);
    expect(
      at({ duration: { fade: 350, slide: 500, flip: 1200 } }, "double").duration
    ).toStrictEqual({ fade: 350, slide: 500, flip: 1200 });
    expect(
      at({ duration: { fade: ANIMATION_MIN_MS - 1 } }).duration
    ).toStrictEqual({ ...DEFAULT_DURATION, fade: ANIMATION_MIN_MS });
    expect(
      at({ duration: { flip: ANIMATION_MAX_MS + 1000 } }).duration?.flip
    ).toBe(ANIMATION_MAX_MS);
    expect(at({ duration: { slide: "long" } }).duration?.slide).toBe(
      DEFAULT_DURATION.slide
    );
    expect(at({ duration: { flip: Number.NaN } }).duration?.flip).toBe(
      DEFAULT_DURATION.flip
    );
  });

  it("reads the bar's clock as a length, with its two ends", () => {
    const idle = (value: unknown) =>
      at({ progressIdleMs: value }).progressIdleMs;

    expect(idle(3000)).toBe(3000);
    expect(idle(PROGRESS_NEVER)).toBe(PROGRESS_NEVER);
    expect(idle(PROGRESS_HOLD_MS)).toBe(PROGRESS_HOLD_MS);
    expect(idle("long")).toBe(PROGRESS_IDLE_MS);
    expect(
      idle(900000),
      "a length past the top of the slider is clamped rather than refused"
    ).toBe(PROGRESS_IDLE_MAX_MS);
  });
});
