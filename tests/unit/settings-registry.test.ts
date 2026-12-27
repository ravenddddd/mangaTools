/**
 * The settings registry: every stored key has a type and a default, and the
 * accessors take missing or malformed values back to that default.
 */
import { describe, expect, it } from "vitest";
import registry from "../../src/core/settings/settings.json";
import type { MangaReaderStoredSettings } from "../../src/core/settings/reader";
import {
  SETTING_KEYS,
  parseFlag,
  settingBool,
  settingDefault,
  settingEnum,
  settingText,
} from "../../src/core/settings/registry";

describe("the settings registry", () => {
  it("declares a type for every key, and a default for every key", () => {
    expect(SETTING_KEYS.length).toBeGreaterThan(0);
    for (const key of SETTING_KEYS) {
      const spec = registry.keys[key];
      expect(spec.type, key).toMatch(/^(bool|string|enum|json)$/);
      expect(spec, `${key} has a default`).toHaveProperty("default");
    }
  });

  it("reads booleans and enums from the registry defaults", () => {
    expect(settingEnum(null, "readerTakeover")).toBe("manga");
    expect(settingEnum({ readerTakeover: "all" }, "readerTakeover")).toBe(
      "all"
    );
    expect(
      settingEnum({ readerTakeover: "everything" }, "readerTakeover")
    ).toBe("everything");
    expect(settingEnum({ readerTakeover: "sideways" }, "readerTakeover")).toBe(
      "manga"
    );
    expect(settingEnum(null, "galleryLoading")).toBe("all");
    expect(settingEnum({ galleryLoading: "paged" }, "galleryLoading")).toBe(
      "paged"
    );
    expect(settingBool(null, "syncListPage")).toBe(false);
    expect(settingBool({ showFlags: "off" }, "showFlags")).toBe(false);
    expect(settingEnum(null, "groupOrder")).toBe("name");
    expect(settingEnum({ groupOrder: "sideways" }, "groupOrder")).toBe("name");
    expect(settingEnum({ groupOrder: "use" }, "groupOrder")).toBe("use");
  });

  it("reads the boolean spellings through one parser", () => {
    expect(parseFlag(null, true)).toBe(true);
    expect(parseFlag("false", true)).toBe(false);
    expect(parseFlag(" TRUE ", false)).toBe(true);
    expect(parseFlag("nonsense", true)).toBe(true);
  });

  it("returns the registry default for a blank string", () => {
    expect(settingText({}, "enabledLanguages")).toBe("");
    expect(settingDefault("icons")).toMatchObject({ mark: "book-open" });
  });

  it("keeps a separate reader default for each reading mode", () => {
    const defaults = settingDefault(
      "readerSettings"
    ) as MangaReaderStoredSettings;
    expect(defaults).toMatchObject({
      readingMode: "single",
      profiles: {
        single: { wheel: { plain: "turn" } },
        double: { wheel: { plain: "turn" } },
        scroll: { wheel: { plain: "scroll" } },
      },
    });
    expect(defaults.profiles.single).not.toHaveProperty("coverAlone");
    expect(defaults.profiles.scroll).not.toHaveProperty("direction");
    expect(defaults.profiles.scroll).not.toHaveProperty("animation");
    expect(defaults.profiles.scroll).not.toHaveProperty("duration");
    for (const profile of [
      defaults.profiles.single,
      defaults.profiles.scroll,
    ]) {
      expect(profile).toMatchObject({
        fitMode: "screen",
        scaleUp: false,
      });
    }
    expect(defaults.profiles.double).not.toHaveProperty("fitMode");
    expect(defaults.profiles.double).not.toHaveProperty("scaleUp");
    expect(defaults.profiles.single.autoPlayIntervalMs).toBe(5000);
    expect(defaults.profiles.double.autoPlayIntervalMs).toBe(5000);
    expect(defaults.profiles.scroll).not.toHaveProperty("autoPlayIntervalMs");
    expect(defaults.profiles.single).not.toHaveProperty("autoScrollSpeed");
    expect(defaults.profiles.double).not.toHaveProperty("autoScrollSpeed");
    expect(defaults.profiles.scroll.autoScrollSpeed).toBe(60);
    for (const profile of Object.values(defaults.profiles)) {
      expect(profile.showArrows).toBe(true);
      expect(profile.pauseOnInteraction).toBe(true);
    }
    expect(defaults.profiles.single).toMatchObject({
      duration: { fade: 200, slide: 200, flip: 1000 },
    });
    expect(defaults.profiles.double.duration).toStrictEqual(
      defaults.profiles.single.duration
    );
  });
});
