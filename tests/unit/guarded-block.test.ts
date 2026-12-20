// @vitest-environment jsdom
/** The shared error boundary: one throwing block disappears, the rest stays. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";
import { guardedBlock } from "../../src/ui/guarded-block";

function Boom(): React.ReactElement {
  throw new Error("boom");
}

function Page(props: { id: string; fail: boolean }): React.ReactElement {
  const Guard = guardedBlock();
  return React.createElement(
    Guard,
    { key: props.id, name: "test block" },
    props.fail
      ? React.createElement(Boom)
      : React.createElement("span", null, "ok")
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("guardedBlock", () => {
  it("starts fresh when its key changes", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const view = render(React.createElement(Page, { id: "a", fail: true }));
    expect(view.container.textContent).toBe("");

    view.rerender(React.createElement(Page, { id: "a", fail: false }));
    expect(view.container.textContent, "same key stays failed").toBe("");

    view.rerender(React.createElement(Page, { id: "b", fail: false }));
    expect(view.container.textContent, "new key remounts").toBe("ok");
  });

  it("drops only the guarded block and logs its name", () => {
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    });
    const Guard = guardedBlock();

    const { container } = render(
      React.createElement(
        "div",
        null,
        React.createElement("span", { className: "outside" }, "safe"),
        React.createElement(
          Guard,
          { name: "test block" },
          React.createElement(Boom)
        )
      )
    );

    expect(container.querySelector(".outside")).toBeTruthy();
    expect(container.textContent).toBe("safe");
    expect(errors.some((line) => line.includes("the test block threw"))).toBe(
      true
    );
  });
});
