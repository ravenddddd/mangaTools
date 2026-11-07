// @vitest-environment jsdom
/**
 * The wheel, on the pages.
 *
 * Ported from the first block of `tests/reader/11-wheel.js`. One notch is one
 * screen — the gesture a hand on a wheel in front of a book makes — and a
 * trackpad's burst of small events is added up rather than turned one screen per
 * event.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import { drawn, settle, startReader } from "../support/reader";

const IDS = ["401", "402", "403", "404", "405"];

const wheel = (container: Element, deltaY: number) =>
  container.dispatchEvent(
    new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true })
  );

beforeEach(() => {
  resetClient();
});

describe("the wheel", () => {
  it("turns a screen for one notch, and adds up a trackpad's small ones", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
    });
    const view = world.container as HTMLElement;

    const opened = drawn();
    expect(opened).toStrictEqual(["/image/401/image"]);

    wheel(view, 120);
    await settle();
    expect(drawn(), "one notch turns a screen").toStrictEqual([
      "/image/402/image",
      "/image/403/image",
    ]);

    // A trackpad sends a burst of small events for one flick: part of a notch does
    // nothing, and the rest is kept.
    const turned = drawn();
    wheel(view, -40);
    wheel(view, -40);
    await settle();
    expect(drawn(), "two thirds of a notch is not a screen").toStrictEqual(
      turned
    );

    wheel(view, -40);
    await settle();
    expect(drawn(), "and the rest of it is the screen back").toStrictEqual(
      opened
    );
  });
});
