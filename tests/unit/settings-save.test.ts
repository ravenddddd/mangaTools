// @vitest-environment jsdom
/**
 * The settings save path: optimistic patches, serialized writes, rollback on
 * failure, and the registry-backed read.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, client, countQueries } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { settings } from "../../src/core/settings";
import { getLocale, setLocaleOverride } from "../../src/i18n";
import { parseReaderSettings } from "../../src/core/settings/reader";
import { refreshSettings, saveSettings } from "../../src/core/settings/sync";
import { builtinShops } from "../../src/features/shops/shop-model";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  resetClient();
  setLocaleOverride(null);
  settings.settingsLoaded = true;
  settings.uiLocale = "";
  settings.fields = true;
  settings.sidebarFilters = null;
  settings.readerTakeover = "manga";
  settings.showFlags = true;
  settings.shops = builtinShops();
  settings.icons = { ...DEFAULT_ICONS };
  settings.enabledLanguages = null;
  settings.readerSettings = parseReaderSettings(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("saveSettings", () => {
  it("applies the change at once and merges it into the stored map", async () => {
    answers.pluginConfig = {
      mangaTools: { fields: true, foreign: "kept" },
    };

    const pending = saveSettings({ fields: false });
    expect(
      settings.fields,
      "the live value answers before the round trip"
    ).toBe(false);

    await pending;
    expect(answers.pluginConfig.mangaTools).toStrictEqual({
      fields: false,
      foreign: "kept",
    });
  });

  it("restores a field's sidebar filter after the field was turned off and on", async () => {
    settings.fieldLanguage = true;
    settings.sidebarFilters = new Set([
      "censorship",
      "translationGroup",
      "original",
    ]);
    answers.pluginConfig = {
      mangaTools: {
        fieldLanguage: "true",
        sidebarFilters: "censorship,translationGroup,original",
      },
    };

    await saveSettings({ fieldLanguage: false });
    await saveSettings({ fieldLanguage: true });

    expect(settings.sidebarFilters?.has("language")).toBe(true);
    expect(
      (answers.pluginConfig.mangaTools as { sidebarFilters?: string })
        .sidebarFilters
    ).toContain("language");
  });

  it("lets the latest click win when two writes overlap", async () => {
    answers.pluginConfig = { mangaTools: { fields: true } };

    await Promise.all([
      saveSettings({ fields: false }),
      saveSettings({ fields: true }),
    ]);

    expect(settings.fields).toBe(true);
    expect(
      (answers.pluginConfig.mangaTools as { fields?: boolean }).fields
    ).toBe(true);
  });

  it("refuses before the first read without changing live settings", async () => {
    settings.settingsLoaded = false;
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await saveSettings({ fields: false });

    expect(
      settings.fields,
      "a refused save leaves the live settings untouched"
    ).toBe(true);
    expect(
      answers.pluginConfig.mangaTools,
      "and nothing reaches Stash"
    ).toBeUndefined();
  });

  it("puts the stored value back when the write fails", async () => {
    answers.pluginConfig = { mangaTools: { fields: true } };
    answers.failMutations = true;
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    });

    await saveSettings({ fields: false });

    expect(settings.fields, "the optimistic value was rolled back").toBe(true);
    expect(
      errors.some((line) => /failed to save plugin settings/.test(line)),
      "and the failure is reported"
    ).toBe(true);
  });
});

describe("refreshSettings", () => {
  it("loads the stored map into the live settings", async () => {
    settings.settingsLoaded = false;
    answers.pluginConfig = {
      mangaTools: { showFlags: "false", fields: "false" },
    };

    refreshSettings();
    expect(settings.settingsLoaded).toBe(false);
    await settle();

    expect(settings.settingsLoaded).toBe(true);
    expect(settings.showFlags).toBe(false);
    expect(settings.fields).toBe(false);
  });

  it("applies a stored interface language override", async () => {
    settings.settingsLoaded = false;
    answers.pluginConfig = { mangaTools: { uiLocale: "zh-CN" } };

    refreshSettings();
    await settle();

    expect(settings.uiLocale).toBe("zh-CN");
    expect(getLocale()).toBe("zh-CN");
  });

  it("migrates the old boolean reader takeover values", async () => {
    settings.settingsLoaded = false;
    answers.pluginConfig = { mangaTools: { readerTakeover: false } };

    refreshSettings();
    await settle();
    expect(settings.readerTakeover).toBe("off");

    settings.settingsLoaded = false;
    answers.pluginConfig = { mangaTools: { readerTakeover: true } };
    refreshSettings();
    await settle();
    expect(settings.readerTakeover).toBe("manga");
  });

  it("coalesces a refresh requested while one is already in flight", async () => {
    settings.settingsLoaded = false;
    answers.pluginConfig = { mangaTools: {} };

    refreshSettings();
    refreshSettings();
    await settle();

    expect(
      countQueries("MangaToolsSettings"),
      "the second request joins the first"
    ).toBe(1);
  });

  it("runs another refresh when a request arrives during the read", async () => {
    settings.settingsLoaded = false;
    answers.pluginConfig = { mangaTools: { fields: false } };
    const original = client.query.bind(client);
    let release = () => {};
    let held = false;
    const spy = vi.spyOn(client, "query").mockImplementation((options) => {
      if (!held && String(options.query ?? "").includes("MangaToolsSettings")) {
        held = true;
        const first = original(options);
        return new Promise((resolve) => {
          release = () => resolve(first);
        });
      }
      return original(options);
    });
    try {
      refreshSettings();
      await settle();
      expect(countQueries("MangaToolsSettings")).toBe(1);

      answers.pluginConfig = { mangaTools: { fields: true } };
      refreshSettings();
      release();
      await settle();
      await settle();

      expect(countQueries("MangaToolsSettings")).toBe(2);
      expect(settings.fields, "the second read brings the newer value").toBe(
        true
      );
    } finally {
      spy.mockRestore();
    }
  });
});
