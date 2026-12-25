// @vitest-environment jsdom
/**
 * Keeping the page's scrollbar gutter reserved while Stash's lightbox is open.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  rememberScrollbarWidth,
  syncLightboxScrollbar,
} from "../../src/features/lightbox/scrollbar-gutter";

const CLASS = "manga-reader-scrollbar";
const VARIABLE = "--manga-reader-scrollbar-width";

const originalInnerWidth = Object.getOwnPropertyDescriptor(
  window,
  "innerWidth"
);
const originalClientWidth = Object.getOwnPropertyDescriptor(
  document.documentElement,
  "clientWidth"
);

function setWidths(inner: number, client: number): void {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: inner,
  });
  Object.defineProperty(document.documentElement, "clientWidth", {
    configurable: true,
    value: client,
  });
}

function restoreProperty(
  target: object,
  key: string,
  descriptor: PropertyDescriptor | undefined
): void {
  if (descriptor) {
    Object.defineProperty(target, key, descriptor);
  } else {
    delete (target as Record<string, unknown>)[key];
  }
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  document.body.innerHTML = "";
  document.body.className = "";
  document.body.style.overflow = "";
  setWidths(1200, 1180);
  rememberScrollbarWidth();
});

afterEach(() => {
  // Let a held gutter drop synchronously, then put the DOM back as found.
  document.body.style.overflow = "auto";
  syncLightboxScrollbar(null);
  vi.useRealTimers();
  document.body.className = "";
  document.documentElement.style.removeProperty(VARIABLE);
  restoreProperty(window, "innerWidth", originalInnerWidth);
  restoreProperty(document.documentElement, "clientWidth", originalClientWidth);
});

describe("lightbox scrollbar gutter", () => {
  it("reserves the measured gutter while a lightbox is open", () => {
    const lightbox = document.createElement("div");
    document.body.appendChild(lightbox);

    syncLightboxScrollbar(lightbox);

    expect(document.body.classList.contains(CLASS)).toBe(true);
    expect(document.documentElement.style.getPropertyValue(VARIABLE)).toBe(
      "20px"
    );
  });

  it("does not remeasure after the body has hidden its scrollbar", () => {
    document.body.style.overflow = "hidden";
    setWidths(1200, 1200);
    const lightbox = document.createElement("div");
    document.body.appendChild(lightbox);

    syncLightboxScrollbar(lightbox);

    expect(document.documentElement.style.getPropertyValue(VARIABLE)).toBe(
      "20px"
    );
  });

  it("keeps the gutter until Stash restores the page overflow", async () => {
    const lightbox = document.createElement("div");
    document.body.appendChild(lightbox);
    syncLightboxScrollbar(lightbox);
    document.body.style.overflow = "hidden";

    syncLightboxScrollbar(null);
    expect(document.body.classList.contains(CLASS)).toBe(true);

    document.body.style.overflow = "auto";
    await tick();

    expect(document.body.classList.contains(CLASS)).toBe(false);
    expect(document.documentElement.style.getPropertyValue(VARIABLE)).toBe("");
  });

  it("keeps the gutter when another lightbox opens before restore", async () => {
    const first = document.createElement("div");
    const second = document.createElement("div");
    document.body.appendChild(first);
    document.body.appendChild(second);
    syncLightboxScrollbar(first);
    document.body.style.overflow = "hidden";
    syncLightboxScrollbar(null);

    syncLightboxScrollbar(second);
    document.body.style.overflow = "auto";
    await tick();
    expect(document.body.classList.contains(CLASS)).toBe(true);

    syncLightboxScrollbar(null);
    expect(document.body.classList.contains(CLASS)).toBe(false);
  });

  it("keeps the gutter while another modal still locks the page", async () => {
    const lightbox = document.createElement("div");
    document.body.appendChild(lightbox);
    syncLightboxScrollbar(lightbox);
    document.body.style.overflow = "hidden";
    document.body.classList.add("modal-open");
    syncLightboxScrollbar(null);

    document.body.style.overflow = "auto";
    await tick();
    expect(document.body.classList.contains(CLASS)).toBe(true);

    document.body.classList.remove("modal-open");
    await tick();
    expect(document.body.classList.contains(CLASS)).toBe(false);
  });

  it("drops the gutter after the fallback timeout", () => {
    vi.useFakeTimers();
    const lightbox = document.createElement("div");
    document.body.appendChild(lightbox);
    syncLightboxScrollbar(lightbox);
    document.body.style.overflow = "hidden";
    syncLightboxScrollbar(null);

    vi.advanceTimersByTime(1000);

    expect(document.body.classList.contains(CLASS)).toBe(false);
  });
});
