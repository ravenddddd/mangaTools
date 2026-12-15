// @vitest-environment jsdom
/**
 * The mark on a card's popover row: appended to the row's React children in the
 * GalleryCard.Popovers result, or drawn as its own row when Stash returned none.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { restoreFake } from "./fakes/intl";
import { resetClient, storeOf } from "./fakes/store";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import { withMangaPopoverMark } from "../../src/features/gallery/cards";
import { settings } from "../../src/core/settings";

const MANGA = { "plugin.mangaTools.manga": "true" };

/** A result shaped like Stash's GalleryCard.Popovers output */
function popoverResult(withRow = true) {
  if (!withRow) return React.createElement(React.Fragment, null);
  return React.createElement(
    React.Fragment,
    null,
    React.createElement("hr"),
    React.createElement(
      "div",
      { className: "btn-group card-popovers" },
      React.createElement("button", { className: "minimal" }, "n")
    )
  );
}

function renderMark(result: React.ReactNode, galleryId: string) {
  return render(
    React.createElement(
      React.Fragment,
      null,
      withMangaPopoverMark(result, galleryId)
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
  it("adds its button to Stash's popover row as a React child", async () => {
    await storeOf([{ id: "1", custom_fields: MANGA }]);

    const { container } = renderMark(popoverResult(), "1");
    const row = container.querySelector(".card-popovers");
    expect(row).toBeTruthy();
    expect(
      row?.children[0]?.textContent,
      "Stash's own button is still there"
    ).toBe("n");
    const mark = row?.querySelector(".manga-tools-mark");
    expect(
      mark,
      "the button is inside Stash's row, not beside it"
    ).toBeTruthy();
    expect(
      row?.lastElementChild?.className,
      "wrapped so the btn-group does not stretch it"
    ).toContain("manga-tools-popover-slot");
    expect(row?.lastElementChild?.querySelector(".manga-tools-mark")).toBe(
      mark
    );
    expect(
      container.querySelector(".manga-tools-popover-anchor"),
      "no DOM anchor is needed"
    ).toBeNull();
  });

  it("makes a row when the card has none", async () => {
    await storeOf([{ id: "1", custom_fields: MANGA }]);

    const { container } = renderMark(popoverResult(false), "1");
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

    const { container } = renderMark(popoverResult(), "1");
    expect(container.querySelector(".manga-tools-mark")).toBeNull();
    expect(
      container.querySelector(".card-popovers")?.children.length,
      "Stash's row is left alone"
    ).toBe(1);
  });

  it("draws nothing when the cover icon is turned off", async () => {
    await storeOf([{ id: "1", custom_fields: MANGA }]);
    settings.coverIcon = false;

    const { container } = renderMark(popoverResult(), "1");
    expect(container.querySelector(".manga-tools-mark")).toBeNull();
  });
});
