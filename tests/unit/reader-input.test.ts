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
import { settings } from "../../src/core/settings";
import {
  dispatchKey,
  drawn,
  press,
  startReader,
  turn,
} from "../support/reader";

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

  it("leaves o to a focused text field", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });
    const before = settings.readerSettingsRaw;
    press("o", true, document.createElement("input"));
    expect(
      settings.readerSettingsRaw,
      "typing o does not shift the pairing"
    ).toBe(before);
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
    const before = settings.readerSettingsRaw;
    const key = press("o", true, document.body, { ctrlKey: true });
    expect(settings.readerSettingsRaw).toBe(before);
    expect(key.defaultPrevented).toBe(false);
  });

  it("are not consumed at the end of the book", async () => {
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
    // Consuming the press would only be a lie about having moved.
    expect(pastTheEnd.defaultPrevented).toBe(false);
    expect(sent, "and nothing is sent").toStrictEqual([]);
  });
});
