// @vitest-environment jsdom
/**
 * The shop list's settings row and the dialog behind it.
 *
 * Ported from `tests/sections/11-shops.js`. The row is not a switch — the list is
 * not something to turn on and off, the switch above it is — so it names the list,
 * says how long it is, and opens the editor.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { ShopsSetting } from "../../src/features/shops/shop-editor";
import { ShopForm } from "../../src/features/shops/shop-form";
import { builtinShops } from "../../src/features/shops/shop-model";
import { settings } from "../../src/core/settings";

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  settings.shops = builtinShops();
});

describe("the shops row", () => {
  it("names the list and how long it is", () => {
    const container = render(
      React.createElement(ShopsSetting, { persist: () => undefined })
    ).container;

    const heading = container.querySelector("h3");
    expect(heading, "the row has a heading").toBeTruthy();
    expect(heading?.textContent, "…with the list's own length in it").toContain(
      String(settings.shops.length)
    );
    expect(container.querySelector("button"), "and a way in").toBeTruthy();
  });

  it("draws the editor when the button is pressed", () => {
    const container = render(
      React.createElement(ShopsSetting, { persist: () => undefined })
    ).container;

    fireEvent.click(container.querySelector("button") as HTMLElement);

    // The editor is a dialog with a row per shop and a way to add one.
    expect(container.ownerDocument.querySelectorAll("x-modal").length).toBe(1);
  });

  it("opens its hidden file input from the icon picker button", () => {
    const container = render(
      React.createElement(ShopForm, {
        shop: settings.shops[0],
        issues: { name: "", domains: "", domainAt: [], regexAt: [] },
        onChange: () => undefined,
      })
    ).container;
    const input = container.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement | null;
    expect(input, "a React file input is rendered").toBeTruthy();
    expect(input?.getAttribute("accept")).toBe("image/*");
    expect(input?.hasAttribute("hidden")).toBe(true);

    const click = vi
      .spyOn(HTMLInputElement.prototype, "click")
      .mockImplementation(() => undefined);
    try {
      fireEvent.click(
        container.querySelector(".manga-tools-shop-icon-pick") as HTMLElement
      );
      expect(click).toHaveBeenCalledTimes(1);
    } finally {
      click.mockRestore();
    }
  });
});
