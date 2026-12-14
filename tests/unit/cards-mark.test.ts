// @vitest-environment jsdom
/**
 * The mark on a card's popover row: an anchor in the plugin's own output, and
 * a portal into Stash's row — made by a layout effect, because making it is a
 * DOM write and a render React discards must not leave one behind.
 *
 * Ported from the popover block of `tests/sections/08-card.js`, against the
 * component rather than through the card patch. The row is Stash's markup, so
 * the test builds it the way a card does: a `.card-popovers` div, then the
 * slot the plugin renders beside it.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { restoreFake } from "./fakes/intl";
import { resetClient, storeOf } from "./fakes/store";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import { MangaPopoverMark } from "../../src/features/gallery/cards";
import { settings } from "../../src/core/settings";

const MANGA = { "plugin.mangaTools.manga": "true" };

/** Renders the mark after a card-popovers row, as a card does */
function onCard(galleryId: string, withRow = true) {
  return render(
    React.createElement(
      "div",
      null,
      withRow
        ? React.createElement(
            "div",
            { className: "btn-group card-popovers" },
            React.createElement("button", { className: "minimal" }, "n")
          )
        : null,
      React.createElement(MangaPopoverMark, { galleryId })
    )
  );
}

beforeEach(() => {
  cleanup();
  resetClient();
  restoreFake();
  settings.coverIcon = true;
});

describe("the card's mark", () => {
  it("portals its button into Stash's popover row", async () => {
    await storeOf([{ id: "1", custom_fields: MANGA }]);

    const { container } = onCard("1");
    const row = container.querySelector(".card-popovers");
    expect(row).toBeTruthy();
    expect(
      row?.querySelector(".manga-tools-mark"),
      "the button is inside Stash's row, not beside it"
    ).toBeTruthy();
    expect(
      container.querySelector(".manga-tools-popover-anchor"),
      "the anchor stays in the card's own output, where the slot is found from"
    ).toBeTruthy();
  });

  it("makes a row when the card has none", async () => {
    await storeOf([{ id: "1", custom_fields: MANGA }]);

    const { container } = onCard("1", false);
    const made = container.querySelector(".manga-tools-popovers");
    expect(
      made,
      "a card with nothing else in its row still gets one"
    ).toBeTruthy();
    expect(made?.className).toContain("card-popovers");
    expect(made?.querySelector(".manga-tools-mark")).toBeTruthy();
  });

  it("draws nothing for a gallery the store does not hold", async () => {
    // The query is filtered by the mark, so a gallery absent from the answer is
    // one the server does not consider manga — that is what the store's
    // presence means, not the value of a key inside it.
    await storeOf([{ id: "2", custom_fields: MANGA }]);

    const { container } = onCard("1");
    expect(container.querySelector(".manga-tools-mark")).toBeNull();
    expect(container.querySelector(".manga-tools-popover-anchor")).toBeNull();
  });

  it("draws nothing when the cover icon is turned off", async () => {
    await storeOf([{ id: "1", custom_fields: MANGA }]);
    settings.coverIcon = false;

    const { container } = onCard("1");
    expect(container.querySelector(".manga-tools-mark")).toBeNull();
  });
});
