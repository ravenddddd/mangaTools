/**
 * The react-dom Stash already has, for the same reason `ui/react.ts` exists.
 *
 * Third-party UI code that imports `react-dom` resolves here through the build
 * alias; the members are read from `PluginApi.ReactDOM` at call time.
 *
 * @packageDocumentation
 */
import type { ReactNode, ReactPortal } from "react";

type ReactDOMLike = Record<string, unknown>;

interface PluginApiLike {
  ReactDOM?: ReactDOMLike;
}

function pluginApi(): PluginApiLike | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { PluginApi?: PluginApiLike }).PluginApi;
}

function lazyMember(name: string): unknown {
  const target = () => {};
  return new Proxy(target, {
    get(_target, property) {
      const api = pluginApi()?.ReactDOM;
      const value = api?.[name];
      return value == null
        ? undefined
        : (value as Record<string, unknown>)[property as string];
    },
    apply(_target, _thisArg, args) {
      const api = pluginApi()?.ReactDOM;
      const value = api?.[name];
      if (!value) return undefined;
      return (value as (...rest: unknown[]) => unknown)(...args);
    },
  });
}

/** The module itself, for `import ReactDOM from "react-dom"`. */
export const ReactDOM = new Proxy(
  {},
  {
    get(_target, property) {
      return pluginApi()?.ReactDOM?.[property as string];
    },
  }
) as unknown;

export default ReactDOM;

/** Forwards react-dom's createPortal to Stash's instance.
 *
 * @param children - The node to render into the portal.
 * @param container - The DOM node to render the portal into.
 * @param key - The optional portal key.
 * @returns The React portal for the children
 */
export const createPortal = lazyMember("createPortal") as (
  children: ReactNode,
  container: Element | DocumentFragment,
  key?: string | null
) => ReactPortal;
