// @vitest-environment jsdom
/**
 * The plugin's own settings page: the feature switches, and what a toggle writes.
 *
 * Ported from the settings-page block of `tests/sections/02-settings.js`. The
 * page is drawn by patching Stash's `PluginSettings` component, so the test
 * renders the plugin's own component directly — the patch that puts it there is
 * the registration test's business.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { mutations } from "./fakes/plugin-api";
import { resetClient } from "./fakes/store";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { NS } from "../../src/core/languages";
import { DEFAULT_ICONS } from "../../src/icons/icon-model";
import { MangaToolsSettings } from "../../src/settings/settings-page";

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  resetClient();
  mutations.length = 0;
  NS.fields = true;
  NS.fieldLanguage = true;
  NS.fieldCensorship = true;
  NS.fieldTranslationGroup = true;
  NS.fieldOriginal = true;
  NS.showFlags = true;
  NS.icons = { ...DEFAULT_ICONS };
  NS.enabledLanguages = null;
  NS.sidebarFilters = null;
  NS.openDetailsBlock = true;
  NS.openEditBlock = true;
  // What the page may assume once Stash has answered: saving before then would
  // write the defaults over the stored map.
  NS.settingsLoaded = true;
});

const page = () => render(React.createElement(MangaToolsSettings)).container;

describe("the settings page", () => {
  it("draws a switch for each feature", () => {
    const text = page().textContent || "";
    expect(text).toContain("Take over Stash's lightbox");
    expect(text).toContain("Shop links");
    expect(text).toContain("Custom fields");
  });

  it("writes the whole map when a switch is turned", () => {
    NS.readerTakeover = true;
    const input = page().querySelector(
      "#mangaTools-readerTakeover"
    ) as HTMLInputElement | null;
    expect(input, "the takeover switch is on the page").toBeTruthy();

    fireEvent.click(input as HTMLInputElement);

    expect(NS.readerTakeover, "the live value follows the switch").toBe(false);

    const write = mutations.find((mutation) =>
      mutation.text.includes("configurePlugin")
    );
    expect(
      write,
      "the setting is written, not only changed in memory"
    ).toBeTruthy();
    expect(
      (write?.variables as { input: { readerTakeover: boolean } }).input
        .readerTakeover
    ).toBe(false);
  });
});
