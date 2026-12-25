// @vitest-environment jsdom
/**
 * The plugin's own settings page: a switch per feature, and what a toggle writes.
 *
 * Ported from the settings-page block of `tests/sections/02-settings.js`. The
 * page is drawn by patching Stash's `PluginSettings` component, so this renders
 * the plugin's own component directly — the patch that puts it there is the
 * registration test's business.
 *
 * **The write merges into the stored map.** `configurePlugin` replaces
 * everything the plugin has stored, so the queue reads the current map fresh and
 * merges the patch into it, keeping keys the page did not touch; and the page
 * waits for the first read before drawing its controls. Both are asserted here,
 * because both are silent when wrong.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { answers, mutations } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import { MangaToolsSettings } from "../../src/features/settings/settings-page";
import { settings } from "../../src/core/settings";
import { getLocale, setLocaleOverride } from "../../src/i18n";
import { saveSettings } from "../../src/core/store";

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  resetClient();
  mutations.length = 0;
  setLocaleOverride(null);
  settings.uiLocale = "";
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
  settings.hideFileGalleryTabs = "all";
  settings.readerTakeover = "manga";
  settings.manageChapters = true;
  // What the page may assume once Stash has answered.
  settings.settingsLoaded = true;
});

const page = () => render(React.createElement(MangaToolsSettings)).container;

function foldCaret(container: HTMLElement, id: string): HTMLButtonElement {
  const input = container.querySelector("#" + id) as HTMLElement;
  return input
    .closest(".setting")
    ?.querySelector(".setting-group-collapse-button") as HTMLButtonElement;
}

function clickCaret(container: HTMLElement, id: string): void {
  fireEvent.click(foldCaret(container, id));
}

function ariaExpanded(container: HTMLElement, id: string): string | null {
  return foldCaret(container, id).getAttribute("aria-expanded");
}

function openLanguage(container: HTMLElement): void {
  clickCaret(container, "mangaTools-fields");
  clickCaret(container, "mangaTools-fieldLanguage");
}

const write = () =>
  mutations.find((mutation) => mutation.text.includes("configurePlugin"));

/** The write queue resolves over a couple of microtasks. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("the settings page", () => {
  it("draws a switch for each feature", () => {
    const text = page().textContent || "";
    expect(text).toContain("Take over Stash's lightbox");
    expect(text).toContain("Shop links");
    expect(text).toContain("Custom fields");
  });

  it("draws each setting note as a muted line of the sub-heading", () => {
    settings.readerTakeover = "manga";
    const container = page();
    clickCaret(container, "mangaTools-readerTakeover");
    clickCaret(container, "mangaTools-manageChapters");
    const notes = [...container.querySelectorAll(".sub-heading .text-muted")];
    expect(notes, "the four setting notes").toHaveLength(4);
    expect(notes[0]?.textContent).toContain("lightbox");
    expect(notes[1]?.textContent).toContain("image lightboxes");
    expect(
      container.querySelector(".manga-tools-settings-note"),
      "no custom callout wrapper"
    ).toBeNull();
  });

  it("folds the rows under a switch independently of the switch", () => {
    const container = page();
    const master = container.querySelector(
      "#mangaTools-fields"
    ) as HTMLInputElement;
    const row = master.closest(".setting") as HTMLElement;
    const caret = row.querySelector(
      ".setting-group-collapse-button"
    ) as HTMLButtonElement;
    expect(caret.getAttribute("aria-expanded"), "starts folded").toBe("false");
    expect(
      container.querySelector("#mangaTools-fieldLanguage"),
      "field rows start folded"
    ).toBeNull();
    expect(
      caret.parentElement?.classList.contains("manga-tools-setting-fold-slot"),
      "the caret sits in the reserved slot"
    ).toBe(true);

    fireEvent.click(caret);
    const fieldRows = container.querySelector("#mangaTools-fieldLanguage");
    expect(
      fieldRows,
      "field rows are drawn while the master switch is on"
    ).toBeTruthy();
    expect(
      fieldRows?.closest("x-collapse"),
      "inside a Collapse"
    ).not.toBeNull();
    expect(caret.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(caret);
    expect(
      container.querySelector("#mangaTools-fieldLanguage"),
      "the caret folds the rows while the switch stays on"
    ).toBeNull();
    expect(settings.fields, "folding does not change the setting").toBe(true);

    fireEvent.click(master);
    expect(settings.fields, "the switch turns the setting off").toBe(false);
    const slot = row.querySelector(".manga-tools-setting-fold-slot");
    expect(
      slot,
      "the fold slot stays reserved when the switch is off"
    ).not.toBeNull();
    expect(
      slot?.querySelector(".setting-group-collapse-button"),
      "there is nothing to fold while the switch is off"
    ).toBeNull();

    fireEvent.click(master);
    expect(
      container.querySelector("#mangaTools-fieldLanguage"),
      "turning the switch back on opens the rows"
    ).toBeTruthy();
  });

  it("remembers a nested switch's fold across its parent folding", () => {
    const container = page();
    clickCaret(container, "mangaTools-fields");
    expect(
      ariaExpanded(container, "mangaTools-fieldLanguage"),
      "the child switch starts folded too"
    ).toBe("false");
    expect(container.querySelector("#mangaTools-showFlags")).toBeNull();

    clickCaret(container, "mangaTools-fieldLanguage");
    expect(container.querySelector("#mangaTools-showFlags")).toBeTruthy();
    clickCaret(container, "mangaTools-fieldLanguage");
    expect(container.querySelector("#mangaTools-showFlags")).toBeNull();

    clickCaret(container, "mangaTools-fields");
    expect(container.querySelector("#mangaTools-fieldLanguage")).toBeNull();

    clickCaret(container, "mangaTools-fields");
    expect(
      container.querySelector("#mangaTools-fieldLanguage"),
      "the child switch is back"
    ).toBeTruthy();
    expect(
      ariaExpanded(container, "mangaTools-fieldLanguage"),
      "and remembers that its rows were folded"
    ).toBe("false");
    expect(container.querySelector("#mangaTools-showFlags")).toBeNull();

    clickCaret(container, "mangaTools-fieldLanguage");
    expect(
      container.querySelector("#mangaTools-showFlags"),
      "the nested rows open again when the child switch is unfolded"
    ).toBeTruthy();
  });

  it("reserves the fold slot on switches without foldable rows", () => {
    const container = page();
    const input = container.querySelector(
      "#mangaTools-openDetailsBlock"
    ) as HTMLInputElement;
    const row = input.closest(".setting") as HTMLElement;
    expect(
      row.querySelector(".manga-tools-setting-controls"),
      "the switch and fold slot share the same control cell"
    ).not.toBeNull();
    const slot = row.querySelector(".manga-tools-setting-fold-slot");
    expect(
      slot,
      "the slot is present even with nothing to fold"
    ).not.toBeNull();
    expect(slot?.querySelector(".setting-group-collapse-button")).toBeNull();
  });

  it("puts the sidebar filters under the custom fields switch", () => {
    const container = page();
    clickCaret(container, "mangaTools-fields");
    const sidebar = container.querySelector("#mangaTools-sidebarFilters");
    expect(sidebar).toBeTruthy();
    expect(
      sidebar?.closest("#mangaTools-fields-rows"),
      "inside the custom fields switch's rows"
    ).not.toBeNull();
  });

  it("draws the shop list editor before the Shop links switch", () => {
    settings.shopLinks = true;
    const container = page();
    const input = container.querySelector(
      "#mangaTools-shopLinks"
    ) as HTMLInputElement;
    const row = input.closest(".setting") as HTMLElement;
    const controls = row.querySelector(
      ".manga-tools-setting-controls"
    ) as HTMLElement;
    const children = [...controls.children];
    const buttonAt = children.findIndex((child) => child.tagName === "BUTTON");
    const switchAt = children.findIndex((child) =>
      child.querySelector("#mangaTools-shopLinks")
    );
    expect(
      buttonAt,
      "the editor button is in the switch row"
    ).toBeGreaterThanOrEqual(0);
    expect(buttonAt, "and sits before the switch").toBeLessThan(switchAt);
  });

  it("shows physical pages as on and disabled under the chapter takeover switch", () => {
    settings.readerTakeover = "manga";
    const container = page();
    clickCaret(container, "mangaTools-readerTakeover");
    expect(
      container.querySelector("#mangaTools-physicalPages"),
      "hidden until chapter management is opened"
    ).toBeNull();
    clickCaret(container, "mangaTools-manageChapters");
    const input = container.querySelector(
      "#mangaTools-physicalPages"
    ) as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.checked, "physical pages are always on").toBe(true);
    expect(input.disabled, "the row cannot be turned off").toBe(true);
  });

  it("keeps chapter takeover under the reader takeover switch", () => {
    const container = page();
    expect(
      container.querySelector("#mangaTools-manageChapters"),
      "hidden until the reader takeover rows are opened"
    ).toBeNull();
    clickCaret(container, "mangaTools-readerTakeover");
    const input = container.querySelector(
      "#mangaTools-manageChapters"
    ) as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.checked).toBe(true);
  });

  it("hides chapter takeover without clearing it when lightbox takeover is off", async () => {
    settings.readerTakeover = "off";
    const container = page();
    expect(container.querySelector("#mangaTools-manageChapters")).toBeNull();

    fireEvent.change(
      container.querySelector(
        "#mangaTools-readerTakeover"
      ) as HTMLSelectElement,
      { target: { value: "manga" } }
    );
    await settle();

    expect(settings.readerTakeover).toBe("manga");
    expect(settings.manageChapters, "the stored preference is kept").toBe(true);
    const input = container.querySelector(
      "#mangaTools-manageChapters"
    ) as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.checked).toBe(true);
  });

  it("writes the reader takeover scope", async () => {
    const container = page();
    const input = container.querySelector(
      "#mangaTools-readerTakeover"
    ) as HTMLSelectElement;
    expect(input.value).toBe("manga");
    expect([...input.options].map((option) => option.text)).toStrictEqual([
      "Off",
      "Manga galleries only",
      "All galleries",
      "All galleries and images",
    ]);

    fireEvent.change(input, { target: { value: "all" } });
    await settle();

    expect(settings.readerTakeover).toBe("all");
    const payload = (write()?.variables as { input?: Record<string, unknown> })
      ?.input;
    expect(payload?.readerTakeover).toBe("all");

    fireEvent.change(input, { target: { value: "everything" } });
    await settle();
    expect(settings.readerTakeover).toBe("everything");
  });

  it("writes the gallery loading mode", async () => {
    const container = page();
    clickCaret(container, "mangaTools-readerTakeover");
    const input = container.querySelector(
      "#mangaTools-galleryLoading"
    ) as HTMLSelectElement;
    expect(input).toBeTruthy();
    expect(input.value).toBe("all");
    expect([...input.options].map((option) => option.text)).toStrictEqual([
      "Load all",
      "Load by pages",
    ]);

    fireEvent.change(input, { target: { value: "paged" } });
    await settle();
    expect(settings.galleryLoading).toBe("paged");
    const payload = (write()?.variables as { input?: Record<string, unknown> })
      ?.input;
    expect(payload?.galleryLoading).toBe("paged");
  });

  it("writes the file-gallery tab mode", async () => {
    const container = page();
    const input = container.querySelector(
      "#mangaTools-hideFileGalleryTabs"
    ) as HTMLSelectElement;
    expect(input.value).toBe("all");
    expect([...input.options].map((option) => option.text)).toStrictEqual([
      "Off",
      "Manga galleries only",
      "All galleries",
    ]);

    fireEvent.change(input, { target: { value: "manga" } });
    await settle();

    expect(settings.hideFileGalleryTabs).toBe("manga");
    const payload = (write()?.variables as { input?: Record<string, unknown> })
      ?.input;
    expect(payload?.hideFileGalleryTabs).toBe("manga");
  });

  it("draws the rows in Stash's settings sections, one card each", () => {
    const container = page();
    const sections = [...container.querySelectorAll(".setting-section")];

    expect(
      sections.map((section) => section.querySelector("h1")?.textContent)
    ).toStrictEqual(["Interface", "Fields", "Reader", "Maintenance"]);
    for (const section of sections) {
      const card = section.querySelector(".card");
      expect(card, "a section is a card").not.toBeNull();
      expect(card?.querySelector(".setting"), "with rows in it").not.toBeNull();
      expect(
        card?.querySelector(".setting-group"),
        "rows are flat, not wrapped in an indenting group"
      ).toBeNull();
    }
  });

  it("places each row in its section", () => {
    const container = page();
    const sectionOf = (selector: string) =>
      container
        .querySelector(selector)
        ?.closest(".setting-section")
        ?.querySelector("h1")?.textContent;

    expect(sectionOf("#mangaTools-uiLocale")).toBe("Interface");
    const interfaceSection = container.querySelector(".setting-section");
    expect(interfaceSection?.textContent).toContain("Icons");
    clickCaret(container, "mangaTools-readerTakeover");
    expect(sectionOf("#mangaTools-manageChapters")).toBe("Reader");
    expect(sectionOf("#mangaTools-shopLinks")).toBe("Fields");
    clickCaret(container, "mangaTools-mark");
    expect(sectionOf("#mangaTools-confirmUnmark")).toBe("Fields");
    expect(sectionOf("#mangaTools-deleteOnUnmark")).toBe("Fields");
    expect(sectionOf("#mangaTools-coverIcon")).toBe("Fields");
    expect(sectionOf("#mangaTools-openDetailsBlock")).toBe("Interface");
    expect(sectionOf("#mangaTools-openEditBlock")).toBe("Interface");
    expect(sectionOf("#mangaTools-hidePerformers")).toBe("Interface");
    expect(sectionOf("#mangaTools-hideFileGalleryTabs")).toBe("Interface");
  });

  it("folds the mark's switches under a plain heading above the custom fields", () => {
    const container = page();
    const row = (
      container.querySelector("#mangaTools-mark") as HTMLElement
    ).closest(".setting") as HTMLElement;
    expect(
      row.closest(".setting-section")?.querySelector("h1")?.textContent,
      "sits in the Fields section"
    ).toBe("Fields");
    expect(row.querySelector("input"), "no switch on the heading").toBeNull();
    const fields = container.querySelector("#mangaTools-fields") as Node;
    expect(
      row.compareDocumentPosition(fields) & Node.DOCUMENT_POSITION_FOLLOWING,
      "the mark comes before the custom fields switch"
    ).toBeTruthy();
    expect(ariaExpanded(container, "mangaTools-mark"), "starts folded").toBe(
      "false"
    );
    expect(container.querySelector("#mangaTools-confirmUnmark")).toBeNull();

    clickCaret(container, "mangaTools-mark");
    expect(ariaExpanded(container, "mangaTools-mark")).toBe("true");
    for (const id of [
      "mangaTools-confirmUnmark",
      "mangaTools-deleteOnUnmark",
      "mangaTools-coverIcon",
    ]) {
      expect(
        container.querySelector("#" + id)?.closest("#mangaTools-mark-rows"),
        `${id} is a child row`
      ).not.toBeNull();
    }

    clickCaret(container, "mangaTools-mark");
    expect(container.querySelector("#mangaTools-confirmUnmark")).toBeNull();
  });

  it("offers the plugin interface language in its own top section", async () => {
    const container = page();
    const select = container.querySelector(
      "#mangaTools-uiLocale"
    ) as HTMLSelectElement;
    expect([...select.options].map((option) => option.value)).toStrictEqual([
      "",
      "en-GB",
      "zh-CN",
      "zh-TW",
    ]);

    fireEvent.change(select, { target: { value: "zh-CN" } });
    await settle();

    expect(settings.uiLocale).toBe("zh-CN");
    expect(getLocale(), "the override applies at once").toBe("zh-CN");
    const payload = (write()?.variables as { input?: Record<string, unknown> })
      ?.input;
    expect(payload?.uiLocale).toBe("zh-CN");
  });

  it("merges the patch into the stored map, keeping keys it did not touch", async () => {
    settings.readerTakeover = "manga";
    answers.pluginConfig = {
      mangaTools: { fields: false, unknownKey: "kept" },
    };
    const input = page().querySelector(
      "#mangaTools-readerTakeover"
    ) as HTMLSelectElement | null;
    expect(input, "the takeover select is on the page").toBeTruthy();

    fireEvent.change(input as HTMLSelectElement, {
      target: { value: "off" },
    });
    await settle();

    expect(settings.readerTakeover, "the live value follows the select").toBe(
      "off"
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
    expect(payload.input).toStrictEqual({
      fields: false,
      unknownKey: "kept",
      readerTakeover: "off",
    });
  });

  it("draws no controls and refuses to save before the settings have been read", async () => {
    // Writing the defaults over the stored map is one toggle resetting every
    // setting — so the page waits for the read, and a direct save is refused.
    settings.settingsLoaded = false;
    const errors: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args) => {
      errors.push(args.map(String).join(" "));
    });

    const container = page();
    expect(
      container.querySelector("#mangaTools-readerTakeover"),
      "no switch before the read"
    ).toBeNull();

    await act(async () => {
      void saveSettings({ readerTakeover: "off" });
      await settle();
    });
    spy.mockRestore();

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
    openLanguage(container);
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
    openLanguage(container);
    const select = picker(container);

    expect(
      [...select.selectedOptions].map((option) => option.value).sort()
    ).toStrictEqual(["en", "ja"]);
  });

  it("writes the picked set, immediately and to the server", async () => {
    settings.enabledLanguages = null;
    const container = page();
    openLanguage(container);
    const select = picker(container);

    for (const option of select.options) {
      option.selected = option.value === "ja" || option.value === "en";
    }
    fireEvent.change(select);
    await settle();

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
    openLanguage(container);
    const select = picker(container);

    for (const option of select.options) option.selected = false;
    fireEvent.change(select);

    expect(
      settings.enabledLanguages,
      "an empty set parses back as no restriction"
    ).toBeNull();
  });
});
