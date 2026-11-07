// @vitest-environment jsdom
/**
 * A tap on the page, and the click the browser sends after it.
 *
 * Ported from the wiring block of `tests/reader/20-touch.js`. The decisions are
 * pinned in `touch.test.ts`; this is what a finger on the page actually does —
 * and the part that is easy to get wrong: the click that follows a tap must not
 * turn a second page.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { drawn, layOut, pointer, settle, startReader } from "../support/reader";

const IDS = ["401", "402", "403", "404", "405"];

beforeEach(() => {
  resetClient();
});

describe("a tap on the page", () => {
  it("turns one page, and the click it sends turns nothing more", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    await settle();

    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });

    // The right third goes on.
    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 800, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 800, y: 300 }));
    await settle();
    expect(drawn(), "the tap turned the page").toStrictEqual([
      "/image/402/image",
    ]);

    // The browser sends a click after every touch. It is not a second turn.
    view.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 800 })
    );
    await settle();
    expect(drawn(), "and its click does not").toStrictEqual([
      "/image/402/image",
    ]);
  });

  it("goes back from the left third", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 2 });
    await settle();

    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });

    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 100, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 100, y: 300 }));
    await settle();

    expect(drawn()).toStrictEqual(["/image/401/image"]);
  });
});
