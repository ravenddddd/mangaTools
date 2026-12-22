import { describe, expect, it } from "vitest";
import {
  buildBook,
  physicalDirection,
  type FlipBook,
  type PageBox,
} from "../../src/features/lightbox/animation/page-curl";
import {
  boxSizesClose,
  CURL_PIXEL_BUDGET,
  CURL_TUNING,
  curlDeviceScale,
  localAt,
  shapeAt,
} from "../../src/features/lightbox/animation/page-curl-canvas";

const LEFT: PageBox = { x: 173.5, y: 0, w: 545.5, h: 763 };
const RIGHT: PageBox = { x: 721, y: 0, w: 545.5, h: 763 };
const PAGE: PageBox = { x: 447.25, y: 0, w: 545.5, h: 763 };

function doubleBook(reading: "ltr" | "rtl", forward: boolean): FlipBook {
  const book = buildBook({
    previous: [LEFT, RIGHT],
    next: [LEFT, RIGHT],
    reading,
    forward,
  });
  if (!book) throw new Error("double book was null");
  return book;
}

function singleBook(reading: "ltr" | "rtl", forward: boolean): FlipBook {
  const book = buildBook({
    previous: [PAGE],
    next: [PAGE],
    reading,
    forward,
  });
  if (!book) throw new Error("single book was null");
  return book;
}

const BOOKS = {
  doubleForward: doubleBook("ltr", true),
  doubleBackward: doubleBook("ltr", false),
  singleForward: singleBook("ltr", true),
  singleBackward: singleBook("ltr", false),
};

describe("canvas arc geometry", () => {
  it("starts and ends flat and never curls past lying down", () => {
    const start = shapeAt(0);
    expect(start.alpha).toBe(0);
    expect(start.phi).toBe(0);
    expect(start.thetaMax).toBe(0);
    const end = shapeAt(1);
    expect(end.alpha).toBeCloseTo(Math.PI, 8);
    expect(end.phi).toBe(0);
    expect(end.thetaMax).toBeCloseTo(Math.PI, 8);
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const shape = shapeAt(t);
      expect(shape.thetaMax).toBeLessThanOrEqual(Math.PI + 1e-9);
      expect(shape.phi).toBeGreaterThanOrEqual(0);
      for (let j = 0; j <= 20; j++) {
        const p = localAt(j / 20, shape.alpha, shape.phi, 545.5);
        expect(p.z).toBeGreaterThanOrEqual(-1e-9);
        expect(p.z).toBeLessThanOrEqual(545.5 + 1e-6);
      }
    }
  });

  it("places the flat leaf on the right then the left page", () => {
    const width = 545.5;
    const start = shapeAt(0);
    const startFree = localAt(1, start.alpha, start.phi, width);
    expect(startFree.lx).toBeCloseTo(width, 6);
    expect(startFree.z).toBeCloseTo(0, 6);
    const end = shapeAt(1);
    const endFree = localAt(1, end.alpha, end.phi, width);
    expect(endFree.lx).toBeCloseTo(-width, 6);
    expect(endFree.z).toBeCloseTo(0, 6);
    expect(CURL_TUNING.phi).toBeGreaterThan(0);
  });
});

describe("canvas backing scale", () => {
  const boxes: PageBox[] = [LEFT, RIGHT];

  it("follows the device pixel ratio and the container zoom", () => {
    expect(curlDeviceScale(1200, 900, boxes, 1, 1)).toBe(1);
    expect(curlDeviceScale(1200, 900, boxes, 2, 1)).toBe(2);
    expect(curlDeviceScale(1200, 900, boxes, 1, 2)).toBe(2);
    expect(curlDeviceScale(1200, 900, boxes, 1.5, 1.5)).toBe(2.25);
  });

  it("caps the GL canvas and its textures together within the pixel budget", () => {
    const scale = curlDeviceScale(2000, 3000, boxes, 4, 4);
    const texturePixels =
      boxes.reduce((sum, box) => sum + box.w * box.h, 0) * 2;
    expect(scale).toBeLessThan(4);
    expect((2000 * 3000 + texturePixels) * scale * scale).toBeLessThanOrEqual(
      CURL_PIXEL_BUDGET + 1
    );
  });
});

describe("physical direction", () => {
  it("maps forward/back onto the physical turn for each reading direction", () => {
    expect(physicalDirection(true, "ltr")).toBe("forward");
    expect(physicalDirection(true, "rtl")).toBe("back");
    expect(physicalDirection(false, "ltr")).toBe("back");
    expect(physicalDirection(false, "rtl")).toBe("forward");
  });
});

describe("buildBook", () => {
  it("identifies double- and single-page books with their direction", () => {
    expect(BOOKS.doubleForward).toStrictEqual({
      mode: "double",
      direction: "forward",
    });
    expect(BOOKS.doubleBackward).toStrictEqual({
      mode: "double",
      direction: "back",
    });
    expect(BOOKS.singleForward).toStrictEqual({
      mode: "single",
      direction: "forward",
    });
    expect(BOOKS.singleBackward).toStrictEqual({
      mode: "single",
      direction: "back",
    });
  });

  it("rejects mismatched or invalid page layouts", () => {
    const base = {
      previous: [LEFT, RIGHT],
      next: [LEFT, RIGHT],
      reading: "ltr" as const,
      forward: true,
    };
    const bad = [
      {
        ...base,
        previous: [LEFT],
      },
      {
        ...base,
        next: [
          { ...LEFT, w: 420 },
          { ...RIGHT, x: 595.5, w: 420 },
        ],
      },
      {
        ...base,
        next: [LEFT, { ...RIGHT, h: 700 }],
      },
      {
        ...base,
        next: [LEFT, { ...RIGHT, y: 1 }],
      },
      {
        ...base,
        next: [LEFT, { ...RIGHT, x: 729 }],
        previous: [LEFT, { ...RIGHT, x: 729 }],
      },
      {
        ...base,
        next: [LEFT, { ...RIGHT, x: 718 }],
        previous: [LEFT, { ...RIGHT, x: 718 }],
      },
      {
        ...base,
        next: [
          { ...LEFT, w: 0 },
          { ...RIGHT, w: 0 },
        ],
        previous: [
          { ...LEFT, w: 0 },
          { ...RIGHT, w: 0 },
        ],
      },
      {
        ...base,
        next: [{ ...LEFT, x: Number.NaN }, RIGHT],
      },
      {
        ...base,
        previous: [LEFT, RIGHT],
        next: [LEFT, RIGHT, LEFT],
      },
      {
        ...base,
        previous: [
          { ...LEFT, h: 79 },
          { ...RIGHT, h: 79 },
        ],
        next: [
          { ...LEFT, h: 79 },
          { ...RIGHT, h: 79 },
        ],
      },
      {
        ...base,
        previous: [PAGE],
        next: [{ ...PAGE, h: 700 }],
      },
      {
        ...base,
        previous: [RIGHT],
        next: [LEFT],
      },
    ];
    for (const params of bad) {
      expect(buildBook(params), JSON.stringify(params.next)).toBeNull();
    }
  });

  it("accepts a uniform sub-pixel jitter and touching pages", () => {
    const shiftedLeft = { ...LEFT, x: LEFT.x + 0.4 };
    const shiftedRight = { ...RIGHT, x: RIGHT.x + 0.4 };
    expect(
      buildBook({
        previous: [LEFT, RIGHT],
        next: [shiftedLeft, shiftedRight],
        reading: "ltr",
        forward: true,
      })
    ).not.toBeNull();

    const touchingRight = { ...RIGHT, x: LEFT.x + LEFT.w };
    expect(
      buildBook({
        previous: [LEFT, touchingRight],
        next: [LEFT, touchingRight],
        reading: "ltr",
        forward: true,
      })
    ).not.toBeNull();
  });

  it("accepts small page-size drift between screens and within a spread", () => {
    expect(
      buildBook({
        previous: [LEFT, RIGHT],
        next: [
          { ...LEFT, x: 168, w: 550 },
          { ...RIGHT, x: 720, w: 552 },
        ],
        reading: "ltr",
        forward: true,
      }),
      "a few pixels of scan-size drift still turns the leaf"
    ).not.toBeNull();

    expect(
      buildBook({
        previous: [LEFT, { ...RIGHT, h: 762 }],
        next: [LEFT, RIGHT],
        reading: "ltr",
        forward: true,
      })
    ).not.toBeNull();

    expect(
      buildBook({
        previous: [PAGE],
        next: [{ ...PAGE, x: PAGE.x - 4, w: PAGE.w + 8 }],
        reading: "ltr",
        forward: true,
      })
    ).not.toBeNull();
  });

  it("allows page boxes within 5% or 2px of each other", () => {
    const box = (w: number) => ({ x: 0, y: 0, w, h: 763 });
    expect(boxSizesClose(box(100), box(105))).toBe(true);
    expect(boxSizesClose(box(100), box(106))).toBe(false);
    expect(boxSizesClose(box(10), box(12))).toBe(true);
    expect(boxSizesClose(box(10), box(13))).toBe(false);
  });
});
