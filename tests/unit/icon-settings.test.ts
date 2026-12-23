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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import { answers } from "./fakes/plugin-api";
import { act, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import {
  DEFAULT_ICONS,
  type IconChoices,
} from "../../src/features/icons/icon-model";
import { settings } from "../../src/core/settings";
import {
  IconsDialog,
  IconsSetting,
} from "../../src/features/icons/icon-settings";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  answers.pluginOperation = { path: "icons/uploaded-icon.svg" };
});

afterEach(() => {
  answers.failMutations = false;
  answers.pluginOperation = null;
  vi.unstubAllGlobals();
});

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
  const dialog = (onSave: (icons: IconChoices) => void = () => undefined) =>
    render(
      React.createElement(IconsDialog, {
        onClose: () => undefined,
        onSave,
      })
    ).container;

  function pendingFileReader() {
    const pending: Array<{
      result: string;
      onload: (() => void) | null;
    }> = [];
    class PendingFileReader {
      result = "";
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsText(): void {
        pending.push(this);
      }
    }
    vi.stubGlobal("FileReader", PendingFileReader);
    return pending;
  }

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

  it("keeps edits made while an SVG upload is still reading", async () => {
    const pending = pendingFileReader();
    const previous = settings.icons;
    settings.icons = { ...DEFAULT_ICONS };
    try {
      const container = dialog();
      const inputs = [
        ...container.querySelectorAll("input.text-input"),
      ] as HTMLInputElement[];
      const fileInputs = [
        ...container.querySelectorAll('input[type="file"]'),
      ] as HTMLInputElement[];
      const markFile = fileInputs[0];
      Object.defineProperty(markFile, "files", {
        configurable: true,
        value: [{ size: 64 }],
      });
      fireEvent.change(markFile);
      expect(pending, "the upload is waiting on FileReader").toHaveLength(1);

      fireEvent.change(inputs[1], { target: { value: "crow" } });
      pending[0].result = "<svg></svg>";
      await act(async () => {
        pending[0].onload?.();
        await settle();
      });

      expect(
        inputs[1].value,
        "the earlier upload does not roll back another slot's edit"
      ).toBe("crow");
    } finally {
      settings.icons = previous;
    }
  });

  it("disables Save for an invalid name and saves a valid draft", () => {
    const previous = settings.icons;
    settings.icons = { ...DEFAULT_ICONS };
    const saved: IconChoices[] = [];
    try {
      const container = dialog((icons) => saved.push(icons));
      const save = container.querySelector(
        ".modal-footer .btn-primary"
      ) as HTMLButtonElement;
      const markInput = container.querySelector(
        "input.text-input"
      ) as HTMLInputElement;
      fireEvent.change(markInput, { target: { value: "not-a-real-icon" } });
      expect(save.disabled, "an invalid name cannot be saved").toBe(true);

      fireEvent.change(markInput, { target: { value: "chess-board" } });
      expect(save.disabled, "a valid name enables Save").toBe(false);
      fireEvent.click(save);
      expect(saved[0].mark, "the draft is handed to the caller").toBe(
        "chess-board"
      );
    } finally {
      settings.icons = previous;
    }
  });

  it("does not log while a name is being typed", () => {
    const previous = settings.icons;
    settings.icons = { ...DEFAULT_ICONS };
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    try {
      const container = dialog();
      const markInput = container.querySelector(
        "input.text-input"
      ) as HTMLInputElement;
      fireEvent.change(markInput, { target: { value: "not-a-real-icon" } });
      expect(
        error,
        "the editor validation and preview stay quiet"
      ).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
      settings.icons = previous;
    }
  });

  it("accepts a self-closing SVG root and saves its asset token", async () => {
    const pending = pendingFileReader();
    const previous = settings.icons;
    settings.icons = { ...DEFAULT_ICONS };
    const saved: IconChoices[] = [];
    try {
      const container = dialog((icons) => saved.push(icons));
      const markFile = container.querySelector(
        'input[type="file"]'
      ) as HTMLInputElement;
      Object.defineProperty(markFile, "files", {
        configurable: true,
        value: [{ size: 64 }],
      });
      fireEvent.change(markFile);
      pending[0].result = "<svg/>";
      await act(async () => {
        pending[0].onload?.();
        await settle();
      });

      fireEvent.click(
        container.querySelector(".modal-footer .btn-primary") as HTMLElement
      );
      expect(saved[0].mark).toBe("asset:icons/uploaded-icon.svg");
    } finally {
      settings.icons = previous;
    }
  });

  it("reports an upload failure without changing the slot", async () => {
    answers.failMutations = true;
    const pending = pendingFileReader();
    const previous = settings.icons;
    settings.icons = { ...DEFAULT_ICONS };
    try {
      const container = dialog();
      const markFile = container.querySelector(
        'input[type="file"]'
      ) as HTMLInputElement;
      Object.defineProperty(markFile, "files", {
        configurable: true,
        value: [{ size: 64 }],
      });
      fireEvent.change(markFile);
      pending[0].result = "<svg></svg>";
      await act(async () => {
        pending[0].onload?.();
        await settle();
      });

      expect(container.textContent).toContain("Could not save that icon");
      const save = container.querySelector(
        ".modal-footer .btn-primary"
      ) as HTMLButtonElement;
      expect(save.disabled, "the refused upload blocks saving").toBe(true);
    } finally {
      settings.icons = previous;
    }
  });

  it("ignores an upload that finishes after its own slot was edited", () => {
    const pending = pendingFileReader();
    const previous = settings.icons;
    settings.icons = { ...DEFAULT_ICONS };
    try {
      const container = dialog();
      const markInput = container.querySelector(
        "input.text-input"
      ) as HTMLInputElement;
      const markFile = container.querySelector(
        'input[type="file"]'
      ) as HTMLInputElement;
      Object.defineProperty(markFile, "files", {
        configurable: true,
        value: [{ size: 64 }],
      });
      fireEvent.change(markFile);
      fireEvent.change(markInput, { target: { value: "torii-gate" } });

      pending[0].result = "<svg></svg>";
      pending[0].onload?.();

      expect(
        markInput.value,
        "the late upload does not overwrite the newer value"
      ).toBe("torii-gate");
      expect(
        container.querySelector("svg.manga-tools-slot-icon.is-mask"),
        "the upload is dropped rather than drawn"
      ).toBeNull();
    } finally {
      settings.icons = previous;
    }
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
