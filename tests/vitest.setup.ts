/**
 * The browser a module assumes when it is imported.
 *
 * Every module publishes itself on `window.MangaTools` when it loads — the
 * handle the old smoke tests reach through. In a page Stash has made that
 * object; under vitest there is none, and the import would throw before a test
 * body ran. Pointing `window` at the global object is enough for a pure module,
 * whose DOM work is inside functions rather than at import time.
 *
 * The React half is here for the modules that hold Stash's components at module
 * scope: `const React = PluginApi.React` runs at import, and the classic JSX
 * transform compiles every element through it. The plugin still renders with
 * Stash's copy at runtime; the npm copy is a test-only stand-in, installed only
 * when nothing has provided one.
 *
 * This is not a page. A test that needs a document adds
 * `// @vitest-environment jsdom` to its own file; this setup does not pretend
 * otherwise, and installs nothing beyond what an import needs.
 */
import * as React from "react";
import * as ReactDOM from "react-dom";
import * as ReactDOMClient from "react-dom/client";

type StubWindow = {
  PluginApi?: {
    React?: unknown;
    ReactDOM?: unknown;
    ReactDOMClient?: unknown;
    components?: Record<string, unknown>;
    libraries?: Record<string, unknown>;
  };
  matchMedia?: (query: string) => unknown;
};

const target = globalThis as unknown as { window?: StubWindow };
if (!target.window) target.window = globalThis as unknown as StubWindow;

const win = target.window;
if (win && !win.PluginApi) {
  win.PluginApi = { React, ReactDOM, ReactDOMClient };
}

// jsdom has no matchMedia; several Stash components branch on it at render.
if (win && !win.matchMedia) {
  win.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  });
}
