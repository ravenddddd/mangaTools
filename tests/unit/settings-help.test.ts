// @vitest-environment jsdom
/**
 * The settings help panel: it opens after a short hover delay and is portalled
 * to the body rather than living inside the setting row.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import {
  HelpIcon,
  sampleLanguageCode,
} from "../../src/features/settings/settings-help";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the help panel", () => {
  it("opens after a hover delay, portalled to body, and closes after leaving", () => {
    const { container } = render(
      React.createElement(HelpIcon, { text: "Help", example: "mark" })
    );
    const trigger = container.querySelector(".manga-tools-help") as HTMLElement;
    expect(trigger).toBeTruthy();

    expect(document.querySelector(".manga-tools-help-card")).toBeNull();
    fireEvent.mouseEnter(trigger);
    act(() => {
      vi.advanceTimersByTime(199);
    });
    expect(document.querySelector(".manga-tools-help-card")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });

    const panel = document.body.querySelector("x-popover");
    expect(panel, "the panel appears in the body").toBeTruthy();
    expect(
      container.querySelector("x-popover"),
      "not inside the setting row"
    ).toBeNull();
    const card = document.body.querySelector(".manga-tools-help-card");
    expect(card).toBeTruthy();
    expect(
      card?.querySelector(".grid-card"),
      "the example is drawn by Stash\x27s native GridCard"
    ).toBeTruthy();
    expect(card?.getAttribute("inert")).toBe("");

    fireEvent.mouseLeave(trigger);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(document.querySelector(".manga-tools-help-card")).toBeNull();
  });
});

describe("the sample language", () => {
  it("maps a Stash UI locale to a language-table code", () => {
    expect(sampleLanguageCode("zh-CN")).toBe("zh-Hans");
    expect(sampleLanguageCode("zh-TW")).toBe("zh-Hant");
    expect(sampleLanguageCode("zh-Hant-HK")).toBe("zh-Hant");
    expect(sampleLanguageCode("ja-JP")).toBe("ja");
    expect(sampleLanguageCode("en-US")).toBe("en");
    expect(sampleLanguageCode("xx-YY")).toBe("");
  });
});
