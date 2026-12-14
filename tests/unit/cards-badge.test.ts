// @vitest-environment jsdom
/**
 * The language badge on a gallery cover: a flag for a language this plugin
 * knows, the raw value for one it does not, and nothing at all for a gallery
 * the store does not hold.
 *
 * Ported from the badge block of `tests/sections/08-card.js`, but against the
 * store rather than through the card patch: the badge is a component, and the
 * patch that mounts it is wiring the card batch can port separately. The store
 * is filled the way the plugin fills it — by the client's answer — so what the
 * badge reads is the same map it reads in a page.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/intl";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import { resetClient, storeOf } from "./fakes/store";
import { LanguageBadge } from "../../src/features/gallery/cards";

const badge = (galleryId: string) =>
  render(React.createElement(LanguageBadge, { galleryId })).container;

beforeEach(() => {
  cleanup();
  resetClient();
});

describe("the language badge", () => {
  it("draws the flag and the name the UI language gives it", async () => {
    await storeOf([
      {
        id: "1",
        custom_fields: {
          "plugin.mangaTools.manga": "true",
          "plugin.mangaTools.language": "ja",
        },
      },
    ]);

    const container = badge("1");
    const chip = container.querySelector(".manga-tools-badge");
    expect(chip).toBeTruthy();
    expect(chip?.getAttribute("aria-label")).toBe("Japanese");
    expect(
      chip?.querySelector(".fi-jp"),
      "the flag is the language's regional one"
    ).toBeTruthy();
  });

  it("shows a value it does not recognise as it is", async () => {
    await storeOf([
      {
        id: "1",
        custom_fields: {
          "plugin.mangaTools.manga": "true",
          "plugin.mangaTools.language": "klingon",
        },
      },
    ]);

    const chip = badge("1").querySelector(".manga-tools-badge");
    expect(chip?.className).toContain("is-unknown");
    expect(chip?.textContent).toBe("klingon");
  });

  it("draws nothing for a gallery the store does not hold", async () => {
    await storeOf([
      {
        id: "1",
        custom_fields: { "plugin.mangaTools.manga": "true" },
      },
    ]);

    expect(
      badge("2").querySelector(".manga-tools-badge"),
      "a gallery missing from the map is not one the server marks as manga"
    ).toBeNull();
    expect(
      badge("1").querySelector(".manga-tools-badge"),
      "and a marked gallery with no language has no badge"
    ).toBeNull();
  });
});
