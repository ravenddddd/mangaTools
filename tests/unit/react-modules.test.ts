/** Lazy forwarding from `ui/react` and `ui/react-dom` to Stash's PluginApi. */
import { afterEach, describe, expect, it, vi } from "vitest";

describe("React module forwarding", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("resolves React members after the module has been imported", async () => {
    vi.stubGlobal("PluginApi", undefined);
    vi.resetModules();
    const { React } = await import("../../src/ui/react");

    const first = vi.fn();
    vi.stubGlobal("PluginApi", { React: { createElement: first } });
    expect(React.createElement).toBe(first);

    const second = vi.fn();
    vi.stubGlobal("PluginApi", { React: { createElement: second } });
    expect(React.createElement).toBe(second);
  });

  it("forwards createPortal calls to the current ReactDOM", async () => {
    vi.stubGlobal("PluginApi", undefined);
    vi.resetModules();
    const { createPortal } = await import("../../src/ui/react-dom");

    const first = vi.fn(() => ({ portal: 1 }));
    vi.stubGlobal("PluginApi", { ReactDOM: { createPortal: first } });
    expect(createPortal("child", {} as Element, "key")).toEqual({ portal: 1 });
    expect(first).toHaveBeenCalledWith("child", {}, "key");

    const second = vi.fn(() => ({ portal: 2 }));
    vi.stubGlobal("PluginApi", { ReactDOM: { createPortal: second } });
    expect(createPortal("child", {} as Element)).toEqual({ portal: 2 });
  });
});
