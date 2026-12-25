// @vitest-environment jsdom
/**
 * The space around the pages.
 *
 * Ported from `tests/reader/05-input.js`. Stash closes its lightbox when a click
 * reaches the slide the pages sit in, and every bit of that slide is behind this
 * plugin's container — so the click is turned back into what Stash would have
 * done with it, which is Escape.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { layOut, settle, startReader } from "../support/reader";

const IDS = ["401", "402", "403", "404", "405"];

beforeEach(() => {
  resetClient();
});

/** Runs one dispatch and returns the keys pressed while it settles. */
async function keysAfter(dispatch: () => void): Promise<string[]> {
  const keys: string[] = [];
  const onKey = (event: KeyboardEvent) => keys.push(event.key);
  document.addEventListener("keydown", onKey);
  try {
    dispatch();
    await settle();
    return keys;
  } finally {
    document.removeEventListener("keydown", onKey);
  }
}

describe("the letterbox", () => {
  it("asks Stash to close, and nothing else sees the click", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
    });

    const keys: string[] = [];
    const clicks: string[] = [];
    document.addEventListener("keydown", (event) => keys.push(event.key));
    document.addEventListener("click", () => clicks.push("click"));

    world.container?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
    await settle();

    expect(keys, "a click on the letterbox asks Stash to close").toStrictEqual([
      "Escape",
    ]);
    expect(clicks, "and nothing else sees it").toStrictEqual([]);
  });

  it("closes when the click lands on the uncovered display", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const keys = await keysAfter(() =>
      (world.container?.parentElement as HTMLElement).dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true })
      )
    );
    expect(keys).toStrictEqual(["Escape"]);
  });

  it("closes on blank space inside a page box but outside its image", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const page = world.container?.querySelector(
      ".manga-reader-page"
    ) as HTMLElement;
    const image = page.querySelector("img") as HTMLElement;
    layOut(page, { left: 400, top: 0, width: 200, height: 600 });
    layOut(image, { left: 400, top: 200, width: 200, height: 200 });
    const keys = await keysAfter(() =>
      page.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          clientX: 500,
          clientY: 50,
        })
      )
    );
    expect(keys).toStrictEqual(["Escape"]);
  });

  it("leaves clicks on overlays inside the display alone", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "single",
    });
    const display = world.container?.parentElement as HTMLElement;
    const control = document.createElement("button");
    display.appendChild(control);
    try {
      const keys = await keysAfter(() =>
        control.dispatchEvent(
          new MouseEvent("click", { bubbles: true, cancelable: true })
        )
      );
      expect(keys).toStrictEqual([]);
    } finally {
      control.remove();
    }
  });
});
