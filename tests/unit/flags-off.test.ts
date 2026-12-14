// @vitest-environment jsdom
/**
 * The two display switches, and that they are independent.
 *
 * Ported from `13b` of `tests/sections/08-card.js`. With flags off, the badge
 * falls back to the language's name rather than disappearing — the flag mapping
 * is lossy, so a name can be preferable without losing the badge — and the space
 * that belonged to the flag goes with it.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient, storeOf } from "./fakes/store";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import { LanguageBadge } from "../../src/features/gallery/cards";
import { MangaDetailsPanel } from "../../src/features/gallery/details";
import { settings } from "../../src/core/settings";

const MANGA = "plugin.mangaTools.manga";

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  resetClient();
  settings.fields = true;
  settings.fieldLanguage = true;
  settings.showFlags = false;
  settings.showCoverBadge = true;
  settings.icons = { ...DEFAULT_ICONS };
  settings.openDetailsBlock = true;
});

describe("with flags off", () => {
  it("the badge becomes the name, and is not the clipped kind", async () => {
    await storeOf([
      {
        id: "1",
        custom_fields: {
          [MANGA]: "true",
          "plugin.mangaTools.language": "zh-Hant",
        },
      },
    ]);

    const chip = render(
      React.createElement(LanguageBadge, { galleryId: "1" })
    ).container.querySelector(".manga-tools-badge");

    expect(chip?.className, "a known name is not the bounded kind").toContain(
      "is-name"
    );
    expect(chip?.textContent).toBe("Traditional Chinese");
  });

  it("the detail row draws no flag, and no space where one would be", () => {
    document.body.innerHTML = '<div class="gallery-details"></div>';
    const panel = document.querySelector(".gallery-details") as HTMLElement;
    render(
      React.createElement(MangaDetailsPanel, {
        values: {
          [MANGA]: "true",
          "plugin.mangaTools.language": "zh-Hant",
        },
        galleryId: "1",
      })
    );

    const row = panel.querySelector(".manga-tools-detail") as HTMLElement;
    expect(row.querySelector(".fi"), "no flag when flags are off").toBeNull();
    expect(
      row.textContent,
      "and the space that belonged to it goes with it"
    ).toBe("Language: Traditional Chinese");
  });
});
