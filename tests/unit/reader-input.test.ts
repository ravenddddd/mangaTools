// @vitest-environment jsdom
/**
 * The keyboard, as the reader takes it.
 *
 * Ported from `tests/reader/05-input.js`. The arrows move the *reader* now, not
 * the lightbox: a press is a screen, nothing is sent anywhere, and the press is
 * consumed so Stash's own handler does not take it too.
 *
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import {
  dispatchKey,
  drawn,
  press,
  settle,
  startReader,
  turn,
} from "../support/reader";
import { deactivate } from "../../src/features/lightbox/reader-render";
import { answers } from "./fakes/plugin-api";

const IDS = ["401", "402", "403", "404", "405"];

beforeEach(() => {
  resetClient();
});

describe("the arrows", () => {
  it("are taken, and drive nothing else", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });

    const sent: string[] = [];
    document.addEventListener("keydown", (event) => sent.push(event.key));

    const forwards = press("ArrowRight");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(
      drawn(),
      "the press lands on the screen after the cover"
    ).toStrictEqual(["/image/402/image", "/image/403/image"]);
    expect(sent, "nothing is sent to the lightbox").toStrictEqual([]);
    expect(
      forwards.defaultPrevented,
      "and the press is consumed, so Stash does not take it too"
    ).toBe(true);
    expect(forwards.cancelBubble, "…and stopped").toBe(true);
  });

  it("pass a press this plugin did not make straight through", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });

    const sent: string[] = [];
    document.addEventListener("keydown", (event) => sent.push(event.key));
    const untrusted = dispatchKey("ArrowRight");
    expect(sent, "an untrusted press is not ours").toStrictEqual([
      "ArrowRight",
    ]);
    expect(untrusted.defaultPrevented, "and it is left alone").toBe(false);
  });

  it("leaves the arrows to a focused select", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });
    const before = drawn();
    const key = press("ArrowRight", true, document.createElement("select"));
    expect(drawn(), "the control keeps the arrow").toStrictEqual(before);
    expect(key.defaultPrevented).toBe(false);
  });

  it("leaves modified shortcuts to the browser", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });
    const key = press("ArrowRight", true, document.body, { ctrlKey: true });
    expect(key.defaultPrevented).toBe(false);
  });

  it("are consumed at the end of the book", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
    });

    turn(world.box, 3);
    await new Promise((resolve) => setTimeout(resolve, 50));

    const sent: string[] = [];
    document.addEventListener("keydown", (event) => sent.push(event.key));
    const pastTheEnd = press("ArrowRight");
    // Stash's own handler would still move its hidden carousel at the edge.
    expect(pastTheEnd.defaultPrevented).toBe(true);
    expect(pastTheEnd.cancelBubble).toBe(true);
    expect(sent, "and nothing is sent").toStrictEqual([]);
  });

  it("consume repeats without turning again", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });
    const before = drawn();
    const repeated = press("ArrowRight", true, document.body, { repeat: true });
    expect(repeated.defaultPrevented, "Stash does not get the repeat").toBe(
      true
    );
    expect(repeated.cancelBubble).toBe(true);
    expect(drawn(), "and the reader does not turn again").toStrictEqual(before);
  });

  it("are handed back when the reader deactivates", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });
    deactivate();
    const before = drawn();
    const key = press("ArrowRight");
    expect(key.defaultPrevented, "Stash owns the arrows again").toBe(false);
    expect(drawn()).toStrictEqual(before);
  });

  it("stay owned while the gallery pages are still loading", async () => {
    let release!: () => void;
    answers.holdReaderGallery = new Promise<void>((resolve) => {
      release = resolve;
    });
    try {
      const world = await startReader({
        galleryId: "49",
        ids: IDS,
        at: 1,
        mode: "double",
      });
      expect(world.container, "the pages have not arrived yet").toBeNull();
      expect(
        world.box.lightbox.classList.contains("manga-reader-takeover"),
        "but the lightbox is already claimed"
      ).toBe(true);

      const arrow = press("ArrowRight");
      expect(arrow.defaultPrevented, "the arrow is swallowed").toBe(true);
      expect(arrow.cancelBubble).toBe(true);
      const shortcut = press("d");
      expect(
        shortcut.defaultPrevented,
        "and Stash's delete shortcut cannot target the hidden image"
      ).toBe(true);
      expect(shortcut.cancelBubble).toBe(true);
    } finally {
      release();
      answers.holdReaderGallery = null;
      await settle(30);
    }
  });
});

describe("Stash's lightbox shortcuts", () => {
  it("are swallowed instead of targeting the parked carousel", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });
    const before = drawn();

    for (const key of ["d", "D", "r", "R", "0", "5", "9", "`"]) {
      const pressed = press(key);
      expect(pressed.defaultPrevented, key + " is consumed").toBe(true);
      expect(pressed.cancelBubble, key + " is stopped").toBe(true);
    }

    expect(drawn(), "no shortcut changes the page").toStrictEqual(before);
  });

  it("leave focused text controls and unrelated keys alone", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });
    const control = press("r", true, document.createElement("input"));
    const unrelated = press("x");
    expect(control.defaultPrevented).toBe(false);
    expect(unrelated.defaultPrevented).toBe(false);
  });

  it("are handed back when the reader deactivates", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });
    deactivate();
    const key = press("r");
    expect(key.defaultPrevented, "Stash owns the lightbox again").toBe(false);
  });
});
