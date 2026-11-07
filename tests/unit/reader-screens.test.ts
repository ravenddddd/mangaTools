// @vitest-environment jsdom
/**
 * How a screen arrives.
 *
 * Ported from `tests/reader/04-screens.js`: a screen is fetched as a whole, so it
 * goes up when all of its images are there rather than one at a time — a screen
 * that appeared in two pieces is the flicker the wait exists to avoid.
 */
import { beforeEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import {
  drawn,
  holdImages,
  press,
  releaseImages,
  settle,
  startReader,
} from "../support/reader";

const IDS = ["401", "402", "403", "404", "405"];

beforeEach(() => {
  resetClient();
  releaseImages();
});

describe("a screen's arrival", () => {
  it("waits for both of its images, then goes up as one", async () => {
    // The cover is up first, so the screen that waits is one the reader turned
    // to — which is the case the wait is for.
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });
    expect(drawn()).toStrictEqual(["/image/401/image"]);

    holdImages();
    press("ArrowRight");
    await settle();

    expect(
      drawn(),
      "the screen being read stays while its pair is arriving"
    ).toStrictEqual(["/image/401/image"]);

    releaseImages();
    await settle();

    expect(drawn(), "and the pair arrives together").toStrictEqual([
      "/image/402/image",
      "/image/403/image",
    ]);
  });
});

describe("a screen on its way", () => {
  it("does not hold the reader forever when an image is slow", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });

    holdImages();
    press("ArrowRight");

    // The budget is what keeps a page that never arrives from freezing the
    // reader: the screen goes up anyway.
    await new Promise((resolve) => setTimeout(resolve, 350));

    expect(
      drawn(),
      "the screen is shown after the budget, image or not"
    ).toStrictEqual(["/image/402/image", "/image/403/image"]);
  });

  it("is never shown late once the reader has left it", async () => {
    await startReader({ galleryId: "8", ids: IDS, at: 1, mode: "double" });

    holdImages();
    press("ArrowRight");
    // A second turn while the first screen is still arriving: whatever was being
    // waited for is not what is being drawn now.
    press("ArrowRight");

    releaseImages();
    await settle();

    expect(
      drawn(),
      "the screen in hand, not the one left behind"
    ).toStrictEqual(["/image/404/image", "/image/405/image"]);
  });
});
