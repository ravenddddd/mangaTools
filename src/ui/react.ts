/**
 * The React Stash already has, reached through `window.PluginApi`.
 *
 * Nothing here imports `react`: the bundle must not carry a second copy, and
 * Stash's own instance is what the rest of the page renders with. The accessor
 * is lazy, so a TSX file can import `React` at module scope and still work when
 * the plugin script runs before `PluginApi` is assigned.
 *
 * @packageDocumentation
 */
import type * as ReactTypes from "react";
import { pluginApi } from "@/core/plugin-api";
import { forward } from "./plugin-module";

/** A mounted React root on a host element */
export interface ReactRoot {
  /**
   * Renders a node into the root.
   *
   * @param node - React node to render
   */
  render(node: unknown): void;
  /** Unmounts the root. */
  unmount(): void;
}

/**
 * Mounts a React root on `host`
 *
 * @param host - Element to mount the root on
 * @returns The mounted React root.
 */
export function mountRoot(host: Element): ReactRoot {
  const client = pluginApi()?.ReactDOMClient;
  if (!client) {
    throw new Error(
      "[mangaTools] Stash PluginApi.ReactDOMClient is unavailable"
    );
  }
  return client.createRoot(host);
}

/**
 * Runs `update` and lets React commit it before returning
 *
 * @param update - Work to flush synchronously
 */
export function flushSyncWork(update: () => void): void {
  pluginApi()?.ReactDOM.flushSync(update);
}

/** A forwarding object so `React.createElement` and hooks resolve at call time. */
export const React: typeof ReactTypes = forward(
  () => pluginApi()?.React
) as typeof ReactTypes;

export default React;
