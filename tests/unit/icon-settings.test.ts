// @vitest-environment jsdom
/**
 * The icons' settings row and the dialog behind it — the two surfaces that
 * write `settings.icons`.
 *
 * Ported from the last block of `tests/sections/12-icons.js`, but rendered
 * rather than inspected: the old stub called the components directly and walked
 * the element tree, which a real React refuses (hooks run outside a renderer).
 * Testing Library is the renderer; the assertions are about what the dialog
 * draws, which is what the old ones were about too.
 */
import { describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import { fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { DEFAULT_ICONS } from "../../src/features/icons/icon-model";
import { settings } from "../../src/core/settings";
import {
  IconsDialog,
  IconsSetting,
} from "../../src/features/icons/icon-settings";

describe("the settings row", () => {
  it("has a heading and a button that opens the dialog", () => {
    const { container } = render(
      React.createElement(IconsSetting, { persist: () => undefined })
    );
    expect(container.querySelector("h3")).toBeTruthy();
    expect(container.querySelector("button")).toBeTruthy();
  });
});

describe("the dialog", () => {
  const dialog = () =>
    render(
      React.createElement(IconsDialog, {
        onClose: () => undefined,
        onSave: () => undefined,
      })
    ).container;

  it("draws one name field per slot, showing the value in force", () => {
    const previous = settings.icons;
    settings.icons = { ...DEFAULT_ICONS };

    try {
      const controls = [...dialog().querySelectorAll("input.text-input")];
      expect(controls.length).toBe(5);
      expect(
        (controls as HTMLInputElement[]).map((control) => control.value)
      ).toStrictEqual([
        settings.icons.mark,
        settings.icons.raw,
        settings.icons.cooked,
        settings.icons.censored,
        settings.icons.uncensored,
      ]);
    } finally {
      settings.icons = previous;
    }
  });

  it("gives every slot a clear button, and only the mark's is disabled", () => {
    const clears = [...dialog().querySelectorAll(".manga-tools-icon-clear")];
    expect(clears.length).toBe(5);
    expect(
      clears.filter((clear) => clear.getAttribute("disabled") !== null).length,
      "the mark cannot be empty"
    ).toBe(1);
  });

  it("opens a hidden React file input from each slot's upload button", () => {
    const container = dialog();
    const inputs = [...container.querySelectorAll('input[type="file"]')];
    expect(inputs.length, "one hidden SVG picker per slot").toBe(5);
    for (const input of inputs) {
      expect(input.getAttribute("accept")).toBe(".svg,image/svg+xml");
      expect(input.hasAttribute("hidden")).toBe(true);
    }

    const click = vi
      .spyOn(HTMLInputElement.prototype, "click")
      .mockImplementation(() => undefined);
    try {
      fireEvent.click(
        container.querySelector(".manga-tools-icon-upload") as HTMLElement
      );
      expect(click).toHaveBeenCalledTimes(1);
    } finally {
      click.mockRestore();
    }
  });
});
