// @vitest-environment jsdom
/**
 * The plugin's own settings page: a switch per feature, and what a toggle writes.
 *
 * Ported from the settings-page block of `tests/sections/02-settings.js`. The
 * page is drawn by patching Stash's `PluginSettings` component, so this renders
 * the plugin's own component directly — the patch that puts it there is the
 * registration test's business.
 *
 * **The write is the whole map.** `configurePlugin` replaces everything the
 * plugin has stored, so a page that saved only what changed would take the rest
 * with it; and a save before the settings have been read would write the defaults
 * over a library's own values. Both are asserted here, because both are silent.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { mutations } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import { MangaToolsSettings } from "../../src/features/settings/settings-page";
import { settings } from "../../src/core/settings";

/** Every key the plugin stores, as the settings page writes them */
const KEYS = [
  "coverIcon",
  "confirmUnmark",
  "deleteOnUnmark",
  "enabledLanguages",
  "fieldCensorship",
  "fieldLanguage",
  "fieldOriginal",
  "fieldTranslationGroup",
  "fields",
  "groupOrder",
  "hidePerformers",
  "icons",
  "manageChapters",
  "openDetailsBlock",
  "openEditBlock",
  "physicalPages",
  "readerSettings",
  "readerTakeover",
  "showCoverBadge",
  "showDisabledFields",
  "showFlags",
  "shopLinks",
  "shops",
  "sidebarFilters",
].sort();

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  resetClient();
  mutations.length = 0;
  settings.fields = true;
  settings.fieldLanguage = true;
  settings.fieldCensorship = true;
  settings.fieldTranslationGroup = true;
  settings.fieldOriginal = true;
  settings.showFlags = true;
  settings.icons = { ...DEFAULT_ICONS };
  settings.enabledLanguages = null;
  settings.sidebarFilters = null;
  settings.openDetailsBlock = true;
  settings.openEditBlock = true;
  // What the page may assume once Stash has answered.
  settings.settingsLoaded = true;
});

const page = () => render(React.createElement(MangaToolsSettings)).container;

const write = () =>
  mutations.find((mutation) => mutation.text.includes("configurePlugin"));

describe("the settings page", () => {
  it("draws a switch for each feature", () => {
    const text = page().textContent || "";
    expect(text).toContain("Take over Stash's lightbox");
    expect(text).toContain("Shop links");
    expect(text).toContain("Custom fields");
  });

  it("draws the rows in Stash's settings sections, one card each", () => {
    const container = page();
    const sections = [...container.querySelectorAll(".setting-section")];

    expect(
      sections.map((section) => section.querySelector("h1")?.textContent)
    ).toStrictEqual([
      "Reader",
      "Chapters",
      "Shops",
      "Fields",
      "Mark and icons",
      "Maintenance",
    ]);
    for (const section of sections) {
      const card = section.querySelector(".card");
      expect(card, "a section is a card").not.toBeNull();
      expect(card?.querySelector(".setting"), "with rows in it").not.toBeNull();
      // One flat list: every child of the card is a row, not a group wrapper
      // that would indent what it holds.
      for (const child of [...(card?.children ?? [])]) {
        expect(
          child.classList.contains("setting"),
          `${child.className} is a row`
        ).toBe(true);
      }
    }
  });

  it("writes the whole map, every key of it", () => {
    settings.readerTakeover = true;
    const input = page().querySelector(
      "#mangaTools-readerTakeover"
    ) as HTMLInputElement | null;
    expect(input, "the takeover switch is on the page").toBeTruthy();

    fireEvent.click(input as HTMLInputElement);

    expect(settings.readerTakeover, "the live value follows the switch").toBe(
      false
    );

    const recorded = write();
    expect(
      recorded,
      "the setting is written, not only changed in memory"
    ).toBeTruthy();
    const payload =
      (recorded?.variables as {
        plugin_id?: string;
        input?: Record<string, unknown>;
      }) || {};

    expect(payload.plugin_id).toBe("mangaTools");
    expect(
      Object.keys(payload.input || {}).sort(),
      "every key, or a write would reset the ones it left out"
    ).toStrictEqual(KEYS);
    expect(payload.input?.readerTakeover).toBe(false);
    // The JSON-shaped settings are written as strings, every slot in them.
    expect(typeof payload.input?.shops).toBe("string");
    expect(typeof payload.input?.icons).toBe("string");
    expect(typeof payload.input?.readerSettings).toBe("string");
  });

  it("refuses to save before the settings have been read", () => {
    // Writing the defaults over the stored map is one toggle resetting every
    // setting — so the save is refused, and said once.
    settings.settingsLoaded = false;
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    });

    const input = page().querySelector(
      "#mangaTools-readerTakeover"
    ) as HTMLInputElement;
    fireEvent.click(input);

    expect(write(), "nothing is sent").toBeUndefined();
    expect(
      errors.some((line) => /have not been read from Stash/.test(line)),
      "and the refusal is reported rather than silent"
    ).toBe(true);
  });
});

describe("the enabled-languages box", () => {
  const picker = (container: HTMLElement) =>
    container.querySelector(
      ".manga-tools-settings-select"
    ) as HTMLSelectElement;

  it("shows no pre-selection when every language is enabled", () => {
    settings.enabledLanguages = null;
    const container = page();
    const select = picker(container);

    expect(select.multiple).toBe(true);
    expect(
      [...select.selectedOptions],
      "no restriction is an empty box, not every language pre-selected"
    ).toStrictEqual([]);
    expect(
      select.getAttribute("data-placeholder"),
      "and the empty box says what it means"
    ).toBe("All languages");
  });

  it("shows the languages that are enabled", () => {
    settings.enabledLanguages = new Set(["ja", "en"]);
    const container = page();
    const select = picker(container);

    expect(
      [...select.selectedOptions].map((option) => option.value).sort()
    ).toStrictEqual(["en", "ja"]);
  });

  it("writes the picked set, immediately and to the server", () => {
    settings.enabledLanguages = null;
    const container = page();
    const select = picker(container);

    for (const option of select.options) {
      option.selected = option.value === "ja" || option.value === "en";
    }
    fireEvent.change(select);

    expect(
      [...(settings.enabledLanguages || [])].sort(),
      "the page's own state follows the box"
    ).toStrictEqual(["en", "ja"]);

    const payload = (write()?.variables as { input?: Record<string, unknown> })
      ?.input;
    expect(
      payload?.enabledLanguages,
      "and the stored form is code-ordered, whoever writes it"
    ).toBe("en,ja");
  });

  it("clearing the box means 'all languages', not 'none'", () => {
    settings.enabledLanguages = new Set(["ja"]);
    const container = page();
    const select = picker(container);

    for (const option of select.options) option.selected = false;
    fireEvent.change(select);

    expect(
      settings.enabledLanguages,
      "an empty set parses back as no restriction"
    ).toBeNull();
  });
});
