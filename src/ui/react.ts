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

interface PluginApiLike {
  React?: typeof ReactTypes;
  ReactDOM: { flushSync(update: () => void): void };
  ReactDOMClient: {
    createRoot(container: Element): {
      render(node: unknown): void;
      unmount(): void;
    };
  };
}

function pluginApi(): PluginApiLike | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { PluginApi?: PluginApiLike }).PluginApi;
}

function getReactDOMClient() {
  return pluginApi()?.ReactDOMClient;
}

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
  const client = getReactDOMClient();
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
export const React: typeof ReactTypes = new Proxy({} as typeof ReactTypes, {
  get(_target, property) {
    const api = pluginApi()?.React;
    if (!api) return undefined;
    return (api as unknown as Record<string, unknown>)[String(property)];
  },
});

export default React;

/**
 * Named forwarders for third-party code that imports a React member by name.
 * The plugin's own components use the `React` proxy above.
 */
function lazyMember(name: string): unknown {
  const target = () => {};
  return new Proxy(target, {
    get(_target, property) {
      const api = pluginApi()?.React as unknown as
        | Record<string, unknown>
        | undefined;
      const value = api?.[name];
      return value == null
        ? undefined
        : (value as Record<string, unknown>)[String(property)];
    },
    apply(_target, thisArg, args) {
      const api = pluginApi()?.React as unknown as
        | Record<string, (...args: unknown[]) => unknown>
        | undefined;
      const value = api?.[name];
      if (!value) return undefined;
      return (value as (...rest: unknown[]) => unknown).apply(thisArg, args);
    },
    construct(_target, args, newTarget) {
      const api = pluginApi()?.React as unknown as
        | Record<string, unknown>
        | undefined;
      const value = api?.[name];
      if (!value) return {};
      return Reflect.construct(
        value as new (
          ...rest: never[]
        ) => unknown,
        args,
        newTarget
      );
    },
  });
}

/** Forwards React's Component export to Stash's instance. */
export const Component = lazyMember("Component");
/** Forwards React's PureComponent export to Stash's instance. */
export const PureComponent = lazyMember("PureComponent");
/** Forwards React's Fragment export to Stash's instance. */
export const Fragment = lazyMember("Fragment");
/** Forwards React's StrictMode export to Stash's instance. */
export const StrictMode = lazyMember("StrictMode");
/** Forwards React's Suspense export to Stash's instance. */
export const Suspense = lazyMember("Suspense");
/** Forwards React's Children export to Stash's instance. */
export const Children = lazyMember("Children");
/** Forwards React's createElement export to Stash's instance. */
export const createElement = lazyMember("createElement");
/** Forwards React's cloneElement export to Stash's instance. */
export const cloneElement = lazyMember("cloneElement");
/** Forwards React's createRef export to Stash's instance. */
export const createRef = lazyMember("createRef");
/** Forwards React's createContext export to Stash's instance. */
export const createContext = lazyMember("createContext");
/** Forwards React's isValidElement export to Stash's instance. */
export const isValidElement = lazyMember("isValidElement");
/** Forwards React's memo export to Stash's instance. */
export const memo = lazyMember("memo");
/** Forwards React's forwardRef export to Stash's instance. */
export const forwardRef = lazyMember("forwardRef");
/** Forwards React's useContext export to Stash's instance. */
export const useContext = lazyMember("useContext");
/** Forwards React's useCallback export to Stash's instance. */
export const useCallback = lazyMember("useCallback");
/** Forwards React's useDebugValue export to Stash's instance. */
export const useDebugValue = lazyMember("useDebugValue");
/** Forwards React's useDeferredValue export to Stash's instance. */
export const useDeferredValue = lazyMember("useDeferredValue");
/** Forwards React's useEffect export to Stash's instance. */
export const useEffect = lazyMember("useEffect");
/** Forwards React's useId export to Stash's instance. */
export const useId = lazyMember("useId");
/** Forwards React's useImperativeHandle export to Stash's instance. */
export const useImperativeHandle = lazyMember("useImperativeHandle");
/** Forwards React's useLayoutEffect export to Stash's instance. */
export const useLayoutEffect = lazyMember("useLayoutEffect");
/** Forwards React's useMemo export to Stash's instance. */
export const useMemo = lazyMember("useMemo");
/** Forwards React's useReducer export to Stash's instance. */
export const useReducer = lazyMember("useReducer");
/** Forwards React's useRef export to Stash's instance. */
export const useRef = lazyMember("useRef");
/** Forwards React's useState export to Stash's instance. */
export const useState = lazyMember("useState");
/** Forwards React's useSyncExternalStore export to Stash's instance. */
export const useSyncExternalStore = lazyMember("useSyncExternalStore");
/** Forwards React's useTransition export to Stash's instance. */
export const useTransition = lazyMember("useTransition");
