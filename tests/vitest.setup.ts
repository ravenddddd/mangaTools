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

// jsdom has no Web Animations. The reader's fade calls `element.animate` without
// waiting on it — a decoration it never reads back — so a stub that returns an
// inert animation is enough for the page to behave as it does in a browser with
// less motion: the fade is skipped, the page is not.
const elementWithAnimate = (globalThis as { Element?: { prototype: object } })
  .Element;
if (elementWithAnimate && !("animate" in elementWithAnimate.prototype)) {
  (elementWithAnimate.prototype as { animate?: unknown }).animate = () => ({
    cancel() {},
    finished: Promise.resolve(),
  });
}

// jsdom loads nothing, so an image with a src never reports itself complete — and
// the reader waits for a screen's images before it puts the screen up. Reporting
// every image as complete is the "the DOM cannot say" branch the reader has for
// exactly this: nothing to wait for, the screen goes up with the turn.
//
// jsdom has no `decode` either, and the reader's own fallback for that is the same
// "nothing to wait for" — so a screen the harness *holds* could never be held.
// Defined here either way, and pending while the images are held.
//
// `holdImages()` / `releaseImages()` in the reader support is the control: both
// answers say "not yet" until it is released, which is a screen arriving in pieces.
const imageState = { held: false, resolvers: [] as (() => void)[] };
(globalThis as { __mangaTestImages?: typeof imageState }).__mangaTestImages =
  imageState;

const imageElement = (
  globalThis as { HTMLImageElement?: { prototype: object } }
).HTMLImageElement;
if (imageElement) {
  Object.defineProperty(imageElement.prototype, "complete", {
    configurable: true,
    get() {
      return !imageState.held;
    },
  });
  Object.defineProperty(imageElement.prototype, "decode", {
    configurable: true,
    writable: true,
    value: () =>
      imageState.held
        ? new Promise<void>((resolve) => imageState.resolvers.push(resolve))
        : Promise.resolve(),
  });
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
