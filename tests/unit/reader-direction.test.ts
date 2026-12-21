// @vitest-environment jsdom
/**
 * The reader's reading direction: the options panel's selector, the spread
 * arrangement, the turn inputs and the horizontal progress bar.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent } from "@testing-library/react";
import "./fakes/plugin-api";
import "./fakes/intl";
import { resetClient } from "./fakes/store";
import {
  clickPage,
  drawn,
  layOut,
  pointer,
  press,
  settle,
  startReader,
} from "../support/reader";

const IDS = ["401", "402", "403", "404", "405"];

beforeEach(() => {
  resetClient();
});

type World = Awaited<ReturnType<typeof startReader>>;

const directionSelect = (world: World) =>
  world.box.lightbox.querySelector(
    "#manga-reader-direction"
  ) as HTMLSelectElement | null;

async function setDirection(world: World, value: "rtl" | "ltr"): Promise<void> {
  const select = directionSelect(world);
  expect(select).toBeTruthy();
  fireEvent.change(select as HTMLSelectElement, { target: { value } });
  await settle();
}

describe("reading direction", () => {
  it("is offered in single and double modes, but not the column", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 1 });
    const select = directionSelect(world) as HTMLSelectElement;
    expect(select.value).toBe("ltr");
    expect([...select.options].map((option) => option.value)).toStrictEqual([
      "rtl",
      "ltr",
    ]);

    (
      world.box.lightbox.querySelector("#manga-reader-scroll") as HTMLElement
    ).click();
    await settle();
    expect(directionSelect(world), "hidden in the column").toBeNull();

    (
      world.box.lightbox.querySelector(
        "#manga-reader-double-page"
      ) as HTMLElement
    ).click();
    await settle();
    expect(directionSelect(world)?.value, "back in double mode").toBe("ltr");
  });

  it("keeps the left-to-right defaults: right half and right arrow turn forward", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
    });
    expect(world.container?.classList.contains("is-ltr")).toBe(true);

    press("ArrowRight");
    await settle();
    expect(drawn()).toStrictEqual(["/image/402/image", "/image/403/image"]);

    press("ArrowLeft");
    await settle();
    expect(drawn()).toStrictEqual(["/image/401/image"]);
  });

  it("switches the spread class and arrow keys to right-to-left", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "double",
    });
    await setDirection(world, "rtl");
    expect(world.container?.classList.contains("is-ltr")).toBe(false);

    press("ArrowLeft");
    await settle();
    expect(drawn()).toStrictEqual(["/image/402/image", "/image/403/image"]);

    press("ArrowRight");
    await settle();
    expect(drawn()).toStrictEqual(["/image/401/image"]);

    (
      world.box.lightbox.querySelector(
        "#manga-reader-single-page"
      ) as HTMLElement
    ).click();
    await settle();
    expect(
      directionSelect(world)?.value,
      "the direction is per reading mode"
    ).toBe("ltr");

    (
      world.box.lightbox.querySelector(
        "#manga-reader-double-page"
      ) as HTMLElement
    ).click();
    await settle();
    expect(directionSelect(world)?.value, "and remembered for double").toBe(
      "rtl"
    );
    expect(world.container?.classList.contains("is-ltr")).toBe(false);
  });

  it("maps the clicked image to its physical side in right-to-left", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 2,
      mode: "double",
      profile: { direction: "rtl" },
    });
    const pages = () =>
      Array.from(
        world.container?.querySelectorAll(
          ".manga-reader-spread .manga-reader-page img"
        ) ?? []
      ) as HTMLElement[];

    clickPage(pages()[1], 80);
    await settle();
    expect(
      drawn(),
      "the left image (second in reading order) goes forward"
    ).toStrictEqual(["/image/404/image", "/image/405/image"]);

    clickPage(pages()[0], 10);
    await settle();
    expect(drawn(), "the right image goes back").toStrictEqual([
      "/image/402/image",
      "/image/403/image",
    ]);
  });

  it("swaps swipes in right-to-left", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      profile: { direction: "rtl" },
    });
    await settle();
    const view = world.container as HTMLElement;
    layOut(view, { left: 0, top: 0, width: 900, height: 600 });

    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 400, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 600, y: 300 }));
    await settle();
    expect(drawn()).toStrictEqual(["/image/402/image"]);

    view.dispatchEvent(pointer("pointerdown", { id: 1, x: 600, y: 300 }));
    document.dispatchEvent(pointer("pointerup", { id: 1, x: 400, y: 300 }));
    await settle();
    expect(drawn()).toStrictEqual(["/image/401/image"]);
  });

  it("mirrors the horizontal progress bar", async () => {
    const world = await startReader({ galleryId: "8", ids: IDS, at: 2 });
    await settle();

    const bar = () =>
      world.box.lightbox.querySelector(".manga-reader-progress") as HTMLElement;
    const thumb = () =>
      world.box.lightbox.querySelector(
        ".manga-reader-progress-thumb"
      ) as HTMLElement;

    expect(bar().classList.contains("is-rtl")).toBe(false);
    expect(thumb().style.left, "page 2 of 5 sits at 25% in LTR").toBe("25%");

    await setDirection(world, "rtl");
    expect(bar().classList.contains("is-rtl")).toBe(true);
    expect(thumb().style.left, "and at 75% in RTL").toBe("75%");
  });

  it("leaves the column's vertical bar unmirrored", async () => {
    const world = await startReader({
      galleryId: "8",
      ids: IDS,
      at: 1,
      mode: "scroll",
    });
    await settle();
    const bar = world.box.lightbox.querySelector(
      ".manga-reader-progress"
    ) as HTMLElement;
    expect(bar.classList.contains("is-rtl")).toBe(false);
  });
});
