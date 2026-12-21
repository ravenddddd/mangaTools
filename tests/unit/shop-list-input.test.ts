// @vitest-environment jsdom
/**
 * The shop form's string-list input: row ids and per-row tooltip ids.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { Bootstrap } from "./fakes/plugin-api";
import "./fakes/intl";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import { ListInput } from "../../src/features/shops/shop-list-input";

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

function listInput(errors: string[] = []) {
  return React.createElement(ListInput, {
    idPrefix: "row",
    label: "Patterns",
    values: ["a", "b"],
    placeholder: "new",
    orderable: true,
    errors,
    onChange: () => undefined,
  });
}

describe("ListInput", () => {
  it("keeps a trailing empty row and stable ids", () => {
    const { container } = render(listInput());
    const inputs = [...container.querySelectorAll("input")];
    expect(inputs.map((input) => input.id)).toStrictEqual([
      "row-0",
      "row-1",
      "row-2",
    ]);
    expect(inputs.map((input) => input.value)).toStrictEqual(["a", "b", ""]);
  });

  it("gives each tooltip a distinct id that survives a re-render", () => {
    const bootstrap = Bootstrap as unknown as Record<string, unknown>;
    const overlay = bootstrap.OverlayTrigger;
    const tooltip = bootstrap.Tooltip;
    const matchMedia = window.matchMedia;
    bootstrap.OverlayTrigger = (props: {
      children: React.ReactNode;
      overlay: React.ReactNode;
    }) =>
      React.createElement(React.Fragment, null, props.children, props.overlay);
    bootstrap.Tooltip = (props: { id: string; children: React.ReactNode }) =>
      React.createElement("span", { "data-tooltip": props.id }, props.children);
    window.matchMedia = (() => ({
      matches: true,
    })) as unknown as typeof matchMedia;
    try {
      const view = render(listInput(["first problem", "second problem"]));
      const ids = () =>
        [...view.container.querySelectorAll("[data-tooltip]")].map((tip) =>
          tip.getAttribute("data-tooltip")
        );
      const first = ids();
      expect(first).toHaveLength(2);
      expect(first[0]).not.toBe(first[1]);

      view.rerender(listInput(["changed problem", "second problem"]));
      expect(ids()).toStrictEqual(first);
    } finally {
      bootstrap.OverlayTrigger = overlay;
      bootstrap.Tooltip = tooltip;
      window.matchMedia = matchMedia;
    }
  });
});
