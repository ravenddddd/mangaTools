// @vitest-environment jsdom
/**
 * The copied Stash pieces under src/native: the keyboard activation helper and
 * the clearable search input, with its input-method guard.
 */
import { describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { ClearableInput } from "../../src/native/components/Shared/ClearableInput";
import { keyboardClickHandler } from "../../src/native/utils/keyboard";
import { resolveSelect } from "../../src/native/stash";

describe("keyboardClickHandler", () => {
  it("treats Enter and Space as a click", () => {
    const onClick = vi.fn();
    const handler = keyboardClickHandler(onClick);
    handler({ key: "Enter" });
    handler({ key: " " });
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("leaves every other key alone", () => {
    const onClick = vi.fn();
    keyboardClickHandler(onClick)({ key: "Tab" });
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("resolveSelect", () => {
  it("resolves Stash's react-select once", () => {
    const Select = resolveSelect();
    expect(Select).toBeTruthy();
    expect(resolveSelect()).toBe(Select);
  });
});

describe("ClearableInput", () => {
  function setup(
    value = "",
    props: Partial<
      Omit<React.ComponentProps<typeof ClearableInput>, "value" | "setValue">
    > = {}
  ) {
    const setValue = vi.fn();
    const onEnter = vi.fn();
    const utils = render(
      React.createElement(ClearableInput, {
        value,
        setValue,
        onEnter,
        ...props,
      })
    );
    const input = utils.container.querySelector(
      "input.clearable-text-field"
    ) as HTMLInputElement;
    expect(input, "the field is a real input").toBeTruthy();
    return { ...utils, setValue, onEnter, input };
  }

  it("types into the controlled value", () => {
    const { input, setValue } = setup("");
    fireEvent.change(input, { target: { value: "ja" } });
    expect(setValue).toHaveBeenCalledWith("ja");
  });

  it("shows the clear button only when there is text", () => {
    const empty = setup("");
    expect(
      empty.container.querySelector(".clearable-text-field-clear")
    ).toBeNull();
    cleanup();

    const filled = setup("ja");
    const button = filled.container.querySelector(
      ".clearable-text-field-clear"
    ) as HTMLElement;
    expect(button, "a filled field offers a clear button").toBeTruthy();
    expect(button.getAttribute("aria-label")).toBe("Clear");
  });

  it("clearing empties the field and puts the caret back in it", () => {
    const { container, input, setValue } = setup("ja");
    fireEvent.click(
      container.querySelector(".clearable-text-field-clear") as HTMLElement
    );
    expect(setValue).toHaveBeenCalledWith("");
    expect(document.activeElement).toBe(input);
  });

  it("Escape blurs the field", () => {
    const { input } = setup("ja");
    input.focus();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(document.activeElement).not.toBe(input);
  });

  it("Enter submits, but not while an input method is composing", () => {
    const { input, onEnter } = setup("ja");

    fireEvent.compositionStart(input);
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
    expect(
      onEnter,
      "the IME is confirming a candidate, not the field"
    ).not.toHaveBeenCalled();

    fireEvent.compositionEnd(input);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onEnter).toHaveBeenCalledTimes(1);
  });
});
