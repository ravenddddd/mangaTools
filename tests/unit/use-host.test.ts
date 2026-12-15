// @vitest-environment jsdom
/**
 * The external-DOM host hook: the lookup waits for the commit and the host is
 * exposed to the render tree only after it has been ensured.
 */
import { describe, expect, it, vi } from "vitest";
import "./fakes/plugin-api";
import { render } from "@testing-library/react";
import * as React from "react";
import { useHost } from "../../src/ui/use-host";

function Probe(props: {
  ensure: () => HTMLElement | null;
  active?: boolean;
  onRender?: () => void;
}) {
  const host = useHost(props.ensure, props.active);
  props.onRender?.();
  return React.createElement("div", {
    "data-host": host ? "ready" : "missing",
  });
}

describe("useHost", () => {
  it("ensures the host only after the first render and exposes it", () => {
    const node = document.createElement("div");
    const ensure = vi.fn(() => node);
    const lookupCountsAtRender: number[] = [];

    const { container } = render(
      React.createElement(Probe, {
        ensure,
        onRender: () => {
          lookupCountsAtRender.push(ensure.mock.calls.length);
        },
      })
    );

    expect(
      lookupCountsAtRender[0],
      "the first render does not touch the document"
    ).toBe(0);
    expect(ensure).toHaveBeenCalled();
    expect(container.firstElementChild?.getAttribute("data-host")).toBe(
      "ready"
    );
  });

  it("skips the lookup while inactive", () => {
    const ensure = vi.fn(() => document.createElement("div"));
    const { container } = render(
      React.createElement(Probe, { ensure, active: false })
    );
    expect(ensure).not.toHaveBeenCalled();
    expect(container.firstElementChild?.getAttribute("data-host")).toBe(
      "missing"
    );
  });
});
