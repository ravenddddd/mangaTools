// @vitest-environment jsdom
/**
 * SortableJS owns the drag gesture in the shop editor and its list fields; these
 * tests stand in for the drag itself and check the reorder each component writes
 * back from its indices.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import * as React from "react";
import { ShopDialog } from "../../src/features/shops/shop-editor";
import { ListInput } from "../../src/features/shops/shop-list-input";
import { builtinShops } from "../../src/features/shops/shop-model";
import { settings } from "../../src/core/settings";

interface DragEvent {
  oldIndex?: number;
  newIndex?: number;
}
interface SortableOptions {
  handle?: string;
  draggable?: string;
  onStart?: () => void;
  onEnd?: (event: DragEvent) => void;
}

const drag = vi.hoisted(() => ({
  calls: [] as { host: Element; options: SortableOptions }[],
}));
vi.mock("sortablejs", () => ({
  default: {
    create: (host: Element, options: SortableOptions) => {
      drag.calls.push({ host, options });
      return { destroy() {} };
    },
  },
}));

function panel(handle: string): SortableOptions {
  const call = drag.calls.find((entry) => entry.options.handle === handle);
  expect(call, handle).toBeTruthy();
  return (call as { options: SortableOptions }).options;
}

beforeEach(() => {
  cleanup();
  document.body.innerHTML = "";
  drag.calls.length = 0;
  settings.shops = builtinShops();
});

function renderDialog(): HTMLElement {
  return render(
    React.createElement(ShopDialog, {
      onClose: () => undefined,
      onSave: () => undefined,
    })
  ).container;
}

describe("the shop editor's drag", () => {
  it("leaves Sortable's default draggable selector in place", () => {
    renderDialog();
    expect(
      "draggable" in panel(".manga-tools-shop-grip"),
      "an explicit undefined would override Sortable's default selector"
    ).toBe(false);
  });

  it("re-emits the list in the order Sortable left it", () => {
    const container = renderDialog();
    const names = () =>
      [...container.querySelectorAll(".manga-tools-shop-name")].map(
        (node) => node.textContent
      );
    const before = names();
    expect(before.length).toBeGreaterThan(2);

    act(() => {
      panel(".manga-tools-shop-grip").onEnd?.({ oldIndex: 0, newIndex: 2 });
    });

    expect(names()).toStrictEqual([
      before[1],
      before[2],
      before[0],
      ...before.slice(3),
    ]);
  });

  it("folds the open form when a drag starts", () => {
    const container = renderDialog();
    fireEvent.click(
      container.querySelector(".manga-tools-shop-row") as HTMLElement
    );
    expect(container.querySelector(".manga-tools-shop-form")).toBeTruthy();

    act(() => {
      panel(".manga-tools-shop-grip").onStart?.();
    });

    expect(container.querySelector(".manga-tools-shop-form")).toBeNull();
  });
});

function ListHarness(): React.ReactElement {
  const [values, setValues] = React.useState(["a", "b", "c"]);
  return React.createElement(ListInput, {
    idPrefix: "test-row",
    label: "Patterns",
    values,
    placeholder: "new",
    orderable: true,
    errors: [],
    onChange: setValues,
  });
}

describe("the list input's drag", () => {
  it("keeps the trailing empty row out of the drag", () => {
    render(React.createElement(ListHarness));
    expect(panel(".drag-handle").draggable).toBe(
      ".manga-tools-shop-list-row:not(.is-trailing)"
    );
  });

  it("re-emits the values in the order Sortable left them", () => {
    const container = render(React.createElement(ListHarness)).container;

    act(() => {
      panel(".drag-handle").onEnd?.({ oldIndex: 0, newIndex: 2 });
    });

    expect(
      [...container.querySelectorAll("input.text-input")].map(
        (input) => (input as HTMLInputElement).value
      )
    ).toStrictEqual(["b", "c", "a", ""]);
  });

  it("keeps the trailing empty row", () => {
    const container = render(React.createElement(ListHarness)).container;

    act(() => {
      panel(".drag-handle").onEnd?.({ oldIndex: 2, newIndex: 0 });
    });

    expect(
      [...container.querySelectorAll("input.text-input")].map(
        (input) => (input as HTMLInputElement).value
      )
    ).toStrictEqual(["c", "a", "b", ""]);
  });
});
